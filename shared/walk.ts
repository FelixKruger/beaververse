// Walk surfaces shared by the player's feet and the townsfolk. No drawing code.
import type { P3 } from './plan.ts';
export interface Solid { x: number; z: number; y0: number; y1: number; r: number; hw?: number; hd?: number; yaw?: number }
export type Deck = { kind: 'ribbon'; points: P3[]; width: number } | { kind: 'disc'; x: number; y: number; z: number; r: number; hole?: number };


export interface Floor { y: number; on: 'grass' | 'wood' | 'stone' }

/** Where feet can go: open ground, walkable decks above it, and things in the way. */
export class Walk {
  private readonly decks: Deck[] = [];
  private readonly solids: Solid[] = [];
  private readonly ground: (x: number, z: number) => number;
  constructor(ground: (x: number, z: number) => number) { this.ground = ground; }

  add(decks: Deck[] = [], solids: Solid[] = []): void { this.decks.push(...decks); this.solids.push(...solids); }
  remove(decks: Deck[] = [], solids: Solid[] = []): void {
    for (const d of decks) { const i = this.decks.indexOf(d); if (i >= 0) this.decks.splice(i, 1); }
    for (const s of solids) { const i = this.solids.indexOf(s); if (i >= 0) this.solids.splice(i, 1); }
  }

  /** The bare ground, without anything built on it. */
  hill(x: number, z: number): number { return this.ground(x, z); }

  /** The highest thing underfoot that is no more than `step` above `y`. */
  floor(x: number, z: number, y: number, step = 0.55): Floor {
    let best = this.ground(x, z), on: Floor['on'] = 'grass';
    for (const d of this.decks) {
      const h = heightOn(d, x, z, y, step);
      if (h !== null && h > best && h <= y + step) { best = h; on = 'wood'; }
    }
    return { y: best, on };
  }

  /** Is there a deck edge here too high to step onto and too low to duck under? */
  ledge(x: number, z: number, y: number, step = 0.55, tall = 1.3): boolean {
    return this.decks.some((d) => { const h = heightOn(d, x, z, y, tall); return h !== null && h > y + step && h < y + tall; });
  }

  /** Push a round body out of anything solid at its height. */
  slide(x: number, z: number, y: number, r = 0.34, tall = 1.1): [number, number] {
    for (let pass = 0; pass < 2; pass++) for (const s of this.solids) {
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

function heightOn(d: Deck, x: number, z: number, y: number, step: number): number | null {
  if (d.kind === 'disc') { const r = Math.hypot(x - d.x, z - d.z); return r <= d.r && r >= (d.hole ?? 0) ? d.y : null; }
  let best: number | null = null;
  const half = d.width / 2;
  for (let i = 1; i < d.points.length; i++) {
    const a = d.points[i - 1]!, b = d.points[i]!, dx = b[0] - a[0], dz = b[2] - a[2], len = dx * dx + dz * dz || 1e-6;
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / len));
    if (Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) > half) continue;
    // Coils pass over themselves, so keep the highest turn that is still within reach.
    const h = a[1] + (b[1] - a[1]) * t;
    if (h <= y + step && (best === null || h > best)) best = h;
  }
  return best;
}
