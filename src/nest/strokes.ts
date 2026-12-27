// What a big paw leaves behind: the land remembers which way it was stroked, the way velvet does, and slowly forgets.
import { DataTexture, LinearFilter, RGBAFormat } from 'three';
import { clamp, smoothstep } from '../engine/noise.ts';
import { valleyMaps } from '../engine/land.ts';

/** One cell is four metres of valley. */
const N = 192, SPAN = 769, WEST = -384.5, NORTH = -64.5, CELL = SPAN / N;
/** Seconds until even the firmest stroke has stood up again. */
const LASTS = 420;

export class Strokes {
  private readonly data = new Uint8Array(N * N * 4);
  private readonly tex = new DataTexture(this.data, N, N, RGBAFormat);
  private dirty = false;
  private wait = 0;
  private old = 0;
  constructor() {
    for (let i = 0; i < this.data.length; i += 4) this.data.set([128, 128, 0, 255], i);
    this.tex.magFilter = this.tex.minFilter = LinearFilter; this.tex.needsUpdate = true;
    valleyMaps.uStroke.value = this.tex;
  }
  /** A paw this wide went from here to there. */
  draw(x0: number, z0: number, x1: number, z1: number, wide: number, press: number): void {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    if (press < 0.05 || len < 0.2) return;
    const ux = dx / len, uz = dz / len, r = wide * 1.05, i0 = Math.max(0, Math.floor((Math.min(x0, x1) - r - WEST) / CELL)), i1 = Math.min(N - 1, Math.ceil((Math.max(x0, x1) + r - WEST) / CELL)), j0 = Math.max(0, Math.floor((Math.min(z0, z1) - r - NORTH) / CELL)), j1 = Math.min(N - 1, Math.ceil((Math.max(z0, z1) + r - NORTH) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = WEST + (i + 0.5) * CELL, z = NORTH + (j + 0.5) * CELL, t = clamp(((x - x0) * dx + (z - z0) * dz) / (len * len)), d = Math.hypot(x - x0 - dx * t, z - z0 - dz * t);
      // Four fingers leave four furrows.
      const across = (x - x0) * uz - (z - z0) * ux, k = (1 - smoothstep(wide * 0.55, r, d)) * press * (0.8 + 0.2 * Math.cos((across / wide) * 12));
      if (k <= 0.01) continue;
      const o = (j * N + i) * 4, a = clamp(k * 1.25);
      this.data[o] = this.data[o]! + (127.5 + 127 * ux - this.data[o]!) * a;
      this.data[o + 1] = this.data[o + 1]! + (127.5 + 127 * uz - this.data[o + 1]!) * a;
      this.data[o + 2] = Math.max(this.data[o + 2]!, 255 * k);
    }
    this.dirty = true;
  }
  tick(dt: number): void {
    this.old += dt;
    if (this.old > LASTS / 85) { this.old = 0; let any = false; for (let i = 2; i < this.data.length; i += 4) if (this.data[i]!) { this.data[i] = Math.max(0, this.data[i]! - 3); any = true; } if (any) this.dirty = true; }
    this.wait -= dt;
    if (this.dirty && this.wait <= 0) { this.dirty = false; this.wait = 0.05; this.tex.needsUpdate = true; }
  }
}
