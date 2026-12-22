// Nonnegative virtual pipes: pressure accelerates four outflows, then available volume limits them together.
// Fixed 1/30 s; Float64, fixed traversal and no randomness. Sources and every sink have explicit volume accounts.
export const FLOW_DT = 1 / 30;
export class Flow {
  readonly n: number;
  readonly depth: Float64Array;
  readonly pipes: Float64Array;
  readonly vx: Float64Array;
  readonly vz: Float64Array;
  readonly wet: Float64Array;
  readonly barrier: Float64Array;
  readonly sources = new Map<number, number>();
  added = 0; drained = 0; lost = 0; steps = 0;
  sleeping = false;
  private quiet = 0;
  private readonly next: Float64Array;
  readonly size: number; readonly cell: number; readonly bed: Float64Array; readonly lake: number; readonly drying: number;
  constructor(size: number, cell: number, bed: Float64Array, lake = -Infinity, drying = 0) {
    this.size = size; this.cell = cell; this.bed = bed; this.lake = lake; this.drying = drying;
    this.n = size * size; this.depth = new Float64Array(this.n); this.next = new Float64Array(this.n); this.pipes = new Float64Array(this.n * 4); this.vx = new Float64Array(this.n); this.vz = new Float64Array(this.n); this.wet = new Float64Array(this.n); this.barrier = new Float64Array(this.n).fill(-Infinity);
  }
  wake(): void { this.sleeping = false; this.quiet = 0; }
  volume(): number { let v = 0; for (const d of this.depth) v += d * this.cell ** 2; return v; }
  step(): boolean {
    if (this.sleeping && !this.sources.size) return false;
    const { size: w, n, cell: dx, bed: h, depth: d, pipes: f, next, barrier: b } = this, area = dx * dx, dt = FLOW_DT;
    for (const [i, rate] of this.sources) { d[i] = d[i]! + rate * dt / area; this.added += rate * dt; }
    let activity = 0, wetness = 0;
    const offsets = [-1, 1, -w, w];
    for (let i = 0; i < n; i++) {
      if (d[i] === 0) { const o = i * 4; f[o] = f[o + 1] = f[o + 2] = f[o + 3] = 0; next[i] = 0; continue; }
      let sum = 0; const surface = h[i]! + d[i]!;
      for (let k = 0; k < 4; k++) {
        const j = i + offsets[k]!, edge = j < 0 || j >= n || (k === 0 && i % w === 0) || (k === 1 && i % w === w - 1), o = i * 4 + k;
        if (edge || d[i]! <= 0) { f[o] = 0; continue; }
        // A log is a raised sill, with one percent seepage below its crest. Water overtops it freely.
        const crest = Math.max(b[i]!, b[j]!), head = surface - Math.max(h[j]! + d[j]!, Math.min(crest, surface));
        const leak = surface < crest ? 0.01 * Math.max(0, surface - h[j]! - d[j]!) : 0;
        f[o] = Math.max(0, f[o]! * 0.94 + dt * 9.81 * dx * (head + leak));
        sum += f[o]!;
      }
      const scale = sum * dt > d[i]! * area ? d[i]! * area / (sum * dt) : 1;
      for (let k = 0; k < 4; k++) f[i * 4 + k] = f[i * 4 + k]! * scale;
      next[i] = d[i]!;
    }
    for (let i = 0; i < n; i++) { if (d[i] === 0) continue; for (let k = 0; k < 4; k++) {
      const v = f[i * 4 + k]! * dt / area;
      if (!v) continue;
      const j = i + offsets[k]!; next[i] = next[i]! - v; next[j] = next[j]! + v; activity = Math.max(activity, v);
    } }
    for (let i = 0; i < n; i++) {
      if (next[i] === 0 && this.wet[i] === 0) { this.vx[i] = this.vz[i] = 0; d[i] = 0; continue; }
      let value = Math.max(0, next[i]!);
      if (h[i]! < this.lake - 0.05) { this.drained += value * area; value = 0; }
      const loss = Math.min(value, this.drying * dt); this.lost += loss * area; value -= loss;
      d[i] = value;
      const divisor = Math.max(value, 0.04) * dx * 2;
      this.vx[i] = Math.max(-8, Math.min(8, (f[i * 4 + 1]! - f[i * 4]!) / divisor));
      this.vz[i] = Math.max(-8, Math.min(8, (f[i * 4 + 3]! - f[i * 4 + 2]!) / divisor));
      this.wet[i] = value > 0.005 ? 1 : Math.max(0, this.wet[i]! - dt / 90); wetness = Math.max(wetness, value <= 0.005 ? this.wet[i]! : 0);
    }
    this.steps++;
    this.quiet = activity < 1e-8 && !wetness && !this.sources.size && (this.drying === 0 || this.volume() < 1e-8) ? this.quiet + 1 : 0;
    if (this.quiet > 30) this.sleeping = true;
    return true;
  }
}
