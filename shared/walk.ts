// Walk surfaces shared by the player's feet and the townsfolk. No drawing code.
import type { P3 } from './plan.ts';
export interface Solid { x: number; z: number; y0: number; y1: number; r: number; hw?: number; hd?: number; yaw?: number }
export type Deck = { kind: 'ribbon'; points: P3[]; width: number; straightEnds?: boolean } | { kind: 'disc'; x: number; y: number; z: number; r: number; hole?: number };


export interface Floor { y: number; on: 'grass' | 'wood' | 'stone' }

/** One square of the map, and what stands in it. A long ribbon is kept as the straight pieces that cross the square. */
interface Cell { decks: { deck: Deck; i: number }[]; solids: Solid[] }
const CELL = 16;
/** A body is pushed at most this far out of its square before the next question is asked. */
const SPILL = 2;
const key = (cx: number, cz: number) => cx * 65536 + cz;

/** Where feet can go: open ground, walkable decks above it, and things in the way. A coarse grid keeps a forest as cheap as a lawn. */
export class Walk {
  private readonly cells = new Map<number, Cell>();
  private readonly ground: (x: number, z: number) => number;
  constructor(ground: (x: number, z: number) => number) { this.ground = ground; }

  private over(x0: number, z0: number, x1: number, z1: number, make: boolean, each: (cell: Cell) => void): void {
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
      let c = this.cells.get(key(cx, cz));
      if (!c && make) this.cells.set(key(cx, cz), (c = { decks: [], solids: [] }));
      if (c) each(c);
    }
  }
  private pieces(d: Deck, make: boolean, each: (cell: Cell, i: number) => void): void {
    if (d.kind === 'disc') { this.over(d.x - d.r, d.z - d.r, d.x + d.r, d.z + d.r, make, (c) => each(c, 0)); return; }
    const w = d.width / 2;
    for (let i = 1; i < d.points.length; i++) { const a = d.points[i - 1]!, b = d.points[i]!; this.over(Math.min(a[0], b[0]) - w, Math.min(a[2], b[2]) - w, Math.max(a[0], b[0]) + w, Math.max(a[2], b[2]) + w, make, (c) => each(c, i)); }
  }
  private round(s: Solid, make: boolean, each: (cell: Cell) => void): void {
    const r = (s.hw === undefined || s.hd === undefined ? s.r : Math.hypot(s.hw, s.hd)) + SPILL;
    this.over(s.x - r, s.z - r, s.x + r, s.z + r, make, each);
  }

  add(decks: readonly Deck[] = [], solids: readonly Solid[] = []): void {
    for (const deck of decks) this.pieces(deck, true, (c, i) => { c.decks.push({ deck, i }); });
    for (const s of solids) this.round(s, true, (c) => { c.solids.push(s); });
  }
  remove(decks: readonly Deck[] = [], solids: readonly Solid[] = []): void {
    for (const deck of decks) this.pieces(deck, false, (c, i) => { const n = c.decks.findIndex((q) => q.deck === deck && q.i === i); if (n >= 0) c.decks.splice(n, 1); });
    for (const s of solids) this.round(s, false, (c) => { const n = c.solids.indexOf(s); if (n >= 0) c.solids.splice(n, 1); });
  }
  private at(x: number, z: number): Cell | undefined { return this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); }

  /** The bare ground, without anything built on it. */
  hill(x: number, z: number): number { return this.ground(x, z); }

  /** The highest thing underfoot that is no more than `step` above `y`. */
  floor(x: number, z: number, y: number, step = 0.55): Floor {
    let best = this.ground(x, z), on: Floor['on'] = 'grass';
    for (const { deck, i } of this.at(x, z)?.decks ?? []) {
      const h = heightOn(deck, i, x, z);
      if (h !== null && h > best && h <= y + step) { best = h; on = 'wood'; }
    }
    return { y: best, on };
  }

  /** Is there a deck edge here too high to step onto and too low to duck under? */
  ledge(x: number, z: number, y: number, step = 0.55, tall = 1.3): boolean {
    for (const { deck, i } of this.at(x, z)?.decks ?? []) { const h = heightOn(deck, i, x, z); if (h !== null && h > y + step && h < y + tall) return true; }
    return false;
  }

  /** Push a round body out of anything solid at its height. */
  slide(x: number, z: number, y: number, r = 0.34, tall = 1.1): [number, number] {
    for (let pass = 0; pass < 2; pass++) for (const s of this.at(x, z)?.solids ?? []) {
      if (y > s.y1 - 0.12 || y + tall < s.y0) continue;
      if (s.hw === undefined || s.hd === undefined) {
        const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz), min = s.r + r;
        if (d < min) { if (d < 1e-4) x += min; else { x = s.x + (dx / d) * min; z = s.z + (dz / d) * min; } }
      } else {
        const c = Math.cos(s.yaw ?? 0), q = Math.sin(s.yaw ?? 0), dx = x - s.x, dz = z - s.z;
        const u = dx * c - dz * q, v = dx * q + dz * c, ou = s.hw + r - Math.abs(u), ov = s.hd + r - Math.abs(v);
        if (ou > 0 && ov > 0) {
          const [nu, nv] = ou < ov ? [u + Math.sign(u || 1) * ou, v] : [u, v + Math.sign(v || 1) * ov];
          x = s.x + nu * c + nv * q; z = s.z - nu * q + nv * c;
        }
      }
    }
    return [x, z];
  }
}

/** How high piece `i` of a deck is here, or null beside it. */
function heightOn(d: Deck, i: number, x: number, z: number): number | null {
  if (d.kind === 'disc') { const r = Math.hypot(x - d.x, z - d.z); return r <= d.r && r >= (d.hole ?? 0) ? d.y : null; }
  const a = d.points[i - 1]!, b = d.points[i]!, dx = b[0] - a[0], dz = b[2] - a[2], len = dx * dx + dz * dz || 1e-6;
  const along = ((x - a[0]) * dx + (z - a[2]) * dz) / len, t = Math.min(1, Math.max(0, along));
  // Square ends on stairs. A round cap at every tread would catch a chest on the next rise.
  if (d.straightEnds) {
    if (along > 1.001 && i < d.points.length - 1) return null;
    if (along < -0.001 && i > 1) {
      // Keep the outside of a bend where neither straight projects onto the path.
      const prev = d.points[i - 2]!;
      if ((x - a[0]) * (a[0] - prev[0]) + (z - a[2]) * (a[2] - prev[2]) < 0) return null;
    }
  }
  return Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) > d.width / 2 ? null : a[1] + (b[1] - a[1]) * t;
}
