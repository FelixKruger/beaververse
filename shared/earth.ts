// Lasting earth, ephemeral water. Centimetre differences keep a five-minute dig the same size as one paw-print.
import type { Isle } from './isle.ts';
import { makeShape } from './isle-land.ts';
import { clamp } from './noise.ts';

export const EARTH_CELLS = 96, EARTH_N = EARTH_CELLS + 1, EARTH_COUNT = EARTH_N ** 2;
export interface Spring { cell: number; rate: number }
export interface Dam { cell: number; axis: 0 | 1 }
export interface Earth { v: 1; dig: string; springs: Spring[]; dams: Dam[] }
export interface EarthPatch { cells: [number, number][]; springs?: Spring[]; dams?: Dam[] }
export type Paw = 'dig' | 'pile' | 'smooth' | 'log' | 'spring' | 'pull';
export const emptyEarth = (): Earth => ({ v: 1, dig: '', springs: [], dams: [] });
const index = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < EARTH_COUNT;

export function readEarth(raw: unknown): Earth | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Earth;
  if (e.v !== 1 || typeof e.dig !== 'string' || (e.dig !== '' && (e.dig.length !== EARTH_COUNT * 4 || !/^[0-9a-f]+$/.test(e.dig)))) return null;
  if (!Array.isArray(e.springs) || e.springs.length > 8 || !e.springs.every(s => s && index(s.cell) && Number.isFinite(s.rate) && s.rate >= 0.1 && s.rate <= 3)) return null;
  if (!Array.isArray(e.dams) || e.dams.length > 48 || !e.dams.every(d => d && index(d.cell) && (d.axis === 0 || d.axis === 1))) return null;
  if (new Set(e.springs.map(s => s.cell)).size !== e.springs.length || new Set(e.dams.map(d => d.cell)).size !== e.dams.length) return null;
  if (e.dig) for (let i = 0; i < EARTH_COUNT; i++) if (Math.abs(decode(e.dig, i)) > 1200) return null;
  return { v: 1, dig: e.dig, springs: e.springs.map(s => ({ cell: s.cell, rate: s.rate })), dams: e.dams.map(d => ({ cell: d.cell, axis: d.axis })) };
}
const decode = (s: string, i: number) => { const n = parseInt(s.slice(i * 4, i * 4 + 4), 16); return n > 32767 ? n - 65536 : n; };
const encode = (n: number) => (n < 0 ? n + 65536 : n).toString(16).padStart(4, '0');

export function readEarthPatch(raw: unknown): EarthPatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as EarthPatch;
  if (!Array.isArray(p.cells) || p.cells.length > 256 || !p.cells.every(c => Array.isArray(c) && c.length === 2 && index(c[0]) && Number.isInteger(c[1]) && Math.abs(c[1]) <= 1200)) return null;
  const e = readEarth({ v: 1, dig: '', springs: p.springs ?? [], dams: p.dams ?? [] });
  return e ? { cells: p.cells.map(c => [c[0], c[1]]), ...(p.springs ? { springs: e.springs } : {}), ...(p.dams ? { dams: e.dams } : {}) } : null;
}

export function patchEarth(old: Earth | undefined, p: EarthPatch): Earth {
  const e = old ?? emptyEarth();
  let dig = e.dig;
  if (p.cells.length) { const a = dig ? dig.match(/.{4}/g)! : Array<string>(EARTH_COUNT).fill('0000'); for (const [i, v] of p.cells) a[i] = encode(v); dig = a.join(''); }
  return { v: 1, dig, springs: p.springs ?? e.springs, dams: p.dams ?? e.dams };
}

export class EarthField {
  readonly half: number;
  readonly step: number;
  readonly base = new Float64Array(EARTH_COUNT);
  readonly bed = new Float64Array(EARTH_COUNT);
  readonly delta = new Int16Array(EARTH_COUNT);
  readonly protected = new Uint8Array(EARTH_COUNT);
  earth: Earth;
  readonly lake: number;
  constructor(isle: Isle) {
    const shape = makeShape(isle); this.half = shape.half; this.step = shape.half * 2 / EARTH_CELLS; this.lake = isle.water.level;
    this.earth = isle.earth ?? emptyEarth();
    const [ax, az] = shape.approach.from, [dx, dz] = shape.approach.dir;
    for (let i = 0; i < EARTH_COUNT; i++) {
      const [x, z] = this.point(i); this.base[i] = shape.height(x, z);
      // The boat lane and its last twelve metres ashore remain walkable. Deeper land keeps its original bed.
      const along = (x - ax) * dx + (z - az) * dz, across = Math.abs((x - ax) * dz - (z - az) * dx);
      this.protected[i] = Number(shape.lane(x, z) || (across < 2.5 && along > -5 && along < isle.land.size * 0.65));
    }
    this.load(this.earth);
  }
  point(i: number): [number, number] { return [-this.half + i % EARTH_N * this.step, -this.half + Math.floor(i / EARTH_N) * this.step]; }
  cell(x: number, z: number): number { return Math.round(clamp((z + this.half) / this.step, 0, EARTH_CELLS)) * EARTH_N + Math.round(clamp((x + this.half) / this.step, 0, EARTH_CELLS)); }
  load(e: Earth): void { this.earth = e; for (let i = 0; i < EARTH_COUNT; i++) { this.delta[i] = e.dig ? decode(e.dig, i) : 0; this.bed[i] = this.protected[i] ? this.base[i]! : clamp(this.base[i]! + this.delta[i]! / 100, Math.min(this.base[i]!, this.lake - 2.8), Math.max(this.base[i]!, this.lake + 42)); } }
  apply(p: EarthPatch): void { this.load(patchEarth(this.earth, p)); }
  at(x: number, z: number, values: Float64Array = this.bed): number {
    const u = clamp((x + this.half) / this.step, 0, EARTH_CELLS - 0.0001), v = clamp((z + this.half) / this.step, 0, EARTH_CELLS - 0.0001), a = Math.floor(u), b = Math.floor(v), t = u - a, s = v - b, i = b * EARTH_N + a;
    return (values[i]! * (1 - t) + values[i + 1]! * t) * (1 - s) + (values[i + EARTH_N]! * (1 - t) + values[i + EARTH_N + 1]! * t) * s;
  }
  difference(x: number, z: number): number { return this.at(x, z) - this.at(x, z, this.base); }
  paw(tool: Paw, x: number, z: number, radius: number, axis: 0 | 1 = 0): EarthPatch {
    const cell = this.cell(x, z), e = this.earth;
    if (this.protected[cell]) return { cells: [] };
    if (tool === 'spring') { const close = e.springs.find(s => Math.abs(s.cell % EARTH_N - cell % EARTH_N) + Math.abs(Math.floor(s.cell / EARTH_N) - Math.floor(cell / EARTH_N)) < 3); return { cells: [], springs: close ? e.springs.filter(s => s !== close) : [...e.springs.slice(-7), { cell, rate: 1.6 }] }; }
    if (tool === 'log' || tool === 'pull') { const close = e.dams.find(d => { const a = this.point(d.cell); return Math.hypot(a[0] - x, a[1] - z) < 2.4; }); return { cells: [], dams: close ? e.dams.filter(d => d !== close) : tool === 'log' ? [...e.dams.slice(-47), { cell, axis }] : e.dams }; }
    const cells: [number, number][] = [], r = Math.max(this.step * 1.5, Math.min(radius, 3)), c = cell % EARTH_N, b = Math.floor(cell / EARTH_N), reach = Math.ceil(r / this.step), target = this.bed[cell]!;
    for (let j = Math.max(1, b - reach); j <= Math.min(EARTH_CELLS - 1, b + reach); j++) for (let a = Math.max(1, c - reach); a <= Math.min(EARTH_CELLS - 1, c + reach); a++) {
      const i = j * EARTH_N + a, [px, pz] = this.point(i), f = Math.max(0, 1 - Math.hypot(px - x, pz - z) / r);
      if (!f || this.protected[i]) continue;
      const d = tool === 'smooth' ? (target - this.bed[i]!) * 0.25 * f : (tool === 'dig' ? -0.22 : 0.22) * f;
      const y = clamp(this.bed[i]! + d, Math.min(this.base[i]!, this.lake - 2.8), Math.max(this.base[i]!, this.lake + 42)), v = Math.round(clamp((y - this.base[i]!) * 100, -1200, 1200));
      if (v !== this.delta[i]) cells.push([i, v]);
    }
    return { cells };
  }
}
