import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { makePaint, Kind } from '../engine/paint.ts';
import { hex, mixHex } from '../engine/kit.ts';
import { noise3 } from '../engine/noise.ts';
import { RINGS } from '../../shared/log.ts';
import type { LogShape } from '../../shared/log.ts';

export const LOG = { long: 1.2, thick: 0.42 } as const;
const BARK = ['#7d4b34', '#d8c9b4', '#8a7a4f', '#7c3b32', '#7a5a3d', '#a09688'];
const FRESH = ['#e8b36c', '#f3d9a6', '#e6c98a', '#d98f62', '#edc37e', '#cdb79a'];
const SIDES = 22;

/** A log lying along x, reshaped live as teeth go round it. */
export class LogMesh {
  readonly mesh: Mesh;
  private readonly geo = new BufferGeometry();
  constructor(shape: LogShape) {
    const rows = RINGS + 2, count = rows * (SIDES + 1) + 2 * (SIDES + 2), idx: number[] = [];
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['aSurf', 4], ['uv', 2]] as const) this.geo.setAttribute(name, new BufferAttribute(new Float32Array(count * size), size));
    // Every triangle turns its face outwards. The other way round you look through the near side at the inside of the far one.
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < SIDES; j++) { const o = i * (SIDES + 1) + j; idx.push(o, o + 1, o + SIDES + 1, o + 1, o + SIDES + 2, o + SIDES + 1); }
    for (const end of [0, 1]) { const base = rows * (SIDES + 1) + end * (SIDES + 2); for (let j = 1; j <= SIDES; j++) idx.push(base, end ? base + j : base + j + 1, end ? base + j + 1 : base + j); }
    this.geo.setIndex(idx);
    this.mesh = new Mesh(this.geo, makePaint({ local: true, gobo: 0.25 }));
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.shape(shape);
  }

  shape(log: LogShape): void {
    const at = (n: string) => this.geo.getAttribute(n) as BufferAttribute, P = at('position'), N = at('normal'), C = at('color'), S = at('aSurf'), T = at('uv');
    const rows = RINGS + 2, bark = hex(BARK[log.wood]!), fresh = hex(FRESH[log.wood]!), deep = mixHex(FRESH[log.wood]!, '#a4602c', 0.5);
    const radius = (i: number) => ((log.cut[Math.min(RINGS - 1, Math.max(0, i - 1))] ?? 100) / 100) * (LOG.thick / 2);
    for (let i = 0; i < rows; i++) {
      const x = -LOG.long / 2 + (i / (rows - 1)) * LOG.long, slope = (radius(Math.min(rows - 1, i + 1)) - radius(Math.max(0, i - 1))) / ((2 * LOG.long) / (rows - 1)), cut = log.cut[Math.min(RINGS - 1, Math.max(0, i - 1))]! / 100;
      for (let j = 0; j <= SIDES; j++) {
        const o = i * (SIDES + 1) + j, a = (j / SIDES) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        // Tooth marks: shallow scoops that only show where wood has gone.
        const bitten = Math.min(1, (1 - cut) * 7), scoop = bitten * 0.012 * Math.sin(a * 7 + i * 2.1) * Math.sin(i * 1.7 + 1);
        const knob = (noise3(c * 1.3 + 4, s * 1.3, x * 3) - 0.5) * 0.022 * (1 - bitten), r = radius(i) + scoop + knob, l = Math.hypot(1, slope);
        P.setXYZ(o, x, c * r, s * r); N.setXYZ(o, -slope / l, c / l, s / l);
        const g = Math.min(1, Math.max(0, bitten * 1.3 - noise3(c * 3, s * 3, i * 0.6) * 0.4)), d = Math.max(0, -scoop * 60);
        C.setXYZ(o, bark[0] + (fresh[0] * (1 - d) + deep[0] * d - bark[0]) * g, bark[1] + (fresh[1] * (1 - d) + deep[1] * d - bark[1]) * g, bark[2] + (fresh[2] * (1 - d) + deep[2] * d - bark[2]) * g);
        S.setXYZW(o, g > 0.5 ? Kind.wood : Kind.bark, 0, 0, 0); T.setXY(o, x, a * r);
      }
    }
    for (const end of [0, 1]) {
      const base = rows * (SIDES + 1) + end * (SIDES + 2), x = (end ? 1 : -1) * (LOG.long / 2), r = radius(end ? rows - 1 : 0), n = end ? 1 : -1;
      for (let j = 0; j <= SIDES + 1; j++) {
        const o = base + j, a = ((j - 1) / SIDES) * Math.PI * 2, k = j === 0 ? 0 : r;
        // The end meets the bark exactly, bumps and all, or you would see into the log.
        const edge = (end ? rows - 1 : 0) * (SIDES + 1) + Math.max(0, j - 1);
        P.setXYZ(o, x + n * (j === 0 ? 0.045 : 0), j ? P.getY(edge) : 0, j ? P.getZ(edge) : 0); N.setXYZ(o, n, 0, 0); C.setXYZ(o, fresh[0], fresh[1], fresh[2]); S.setXYZW(o, Kind.wood, 0, 0, 0); T.setXY(o, Math.cos(a) * k * 3, Math.sin(a) * k * 3);
      }
    }
    for (const n of ['position', 'normal', 'color', 'aSurf', 'uv']) at(n).needsUpdate = true;
  }
  dispose(): void { this.geo.dispose(); }
}
