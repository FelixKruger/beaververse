// A small set of marks, whittled rather than drawn: every curve is planed into short straight cuts.
import { rng } from '../engine/noise.ts';

type Pt = readonly [number, number];
/** `line` is a cut groove, `loop` a closed one, `chip` a solid piece. Points are on a 32 by 32 board. `sharp` keeps the corners. */
type Mark = { line?: Pt[]; loop?: Pt[]; chip?: Pt[]; w?: number; sharp?: boolean };

const ring = (x: number, y: number, r: number, n = 9, ry = r): Pt[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - 1.2; return [x + Math.cos(a) * r, y + Math.sin(a) * ry] as const; });

const MARKS = {
  pile: [
    { line: [[3,25],[7,21],[11,21],[16,14],[22,18],[24,22],[29,25],[3,25]], w:2.6 },
    { chip: ring(10,11,2.5) }, { chip: ring(17,5,2) }, { chip: ring(23,11,1.6) },
  ],
  smooth: [
    { line: [[3,23],[10,21],[22,23],[29,21]], w:3 },
    { line: [[4,14],[28,14],[28,18],[4,18],[4,14]], w:2.5, sharp:true },
    { line: [[11,13],[12,7],[20,7],[21,13]], w:2.8 },
  ],
  log: [
    { line: [[3,9],[29,12],[28,17],[3,14],[3,9]], w:2.2, sharp:true },
    { line: [[4,20],[28,18],[29,23],[4,25],[4,20]], w:2.1, sharp:true },
    { line: [[8,4],[11,28]], w:3 }, { line: [[25,5],[20,28]], w:3 },
  ],
  spring: [
    { loop: [[16,3],[12,10],[9,15],[10,20],[16,23],[22,20],[23,15],[20,10]], w:2.5 },
    { line: [[6,21],[3,24],[6,27],[16,29],[26,27],[29,24],[26,21]], w:2.4 },
  ],
  tail: [
    { loop: [[13.6, 29.5], [13.2, 24.5], [8.6, 19.5], [7, 12.5], [9.6, 5.6], [16, 3], [22.4, 5.6], [25, 12.5], [23.4, 19.5], [18.8, 24.5], [18.4, 29.5]], w: 2.5 },
    ...([[16, 7.6], [12.2, 11.4], [19.8, 11.4], [16, 15.2], [12.4, 19], [19.6, 19], [16, 22.6]] as Pt[]).map(([x, y]): Mark => ({ chip: [[x, y - 2.3], [x + 2.1, y], [x, y + 2.3], [x - 2.1, y]], sharp: true })),
  ],
  paw: [
    { chip: [[16, 15.4], [21.8, 17.8], [24, 22.8], [21.6, 27.4], [16, 26.4], [10.4, 27.4], [8, 22.8], [10.2, 17.8]] },
    { chip: ring(5.6, 15.4, 2.7, 7, 3.4) }, { chip: ring(11.4, 8.6, 2.9, 7, 4) }, { chip: ring(20.6, 8.6, 2.9, 7, 4) }, { chip: ring(26.4, 15.4, 2.7, 7, 3.4) },
  ],
  hop: [
    { line: [[8, 15.4], [16, 6], [24, 15.4]], w: 3.8, sharp: true },
    { line: [[16, 8], [16, 21]], w: 3.4 },
    { line: [[5, 26.4], [10.5, 28.4], [16, 26.4], [21.5, 28.4], [27, 26.4]], w: 2.5 },
  ],
  bite: [
    { loop: [[18.4, 4.2], [11, 4.8], [5, 10.6], [3.9, 18.4], [8.4, 25.6], [16.6, 28.3], [24.4, 25.2], [28, 18], [24.6, 15.8], [24.2, 11.6], [20.2, 11.4], [18, 8.2]], w: 2.6, sharp: true },
    { chip: ring(12.4, 14, 1.8, 6) }, { chip: ring(17.4, 20.6, 1.8, 6) }, { chip: ring(10.6, 20.4, 1.4, 6) }, { chip: ring(26.4, 6.4, 1.5, 5) },
  ],
  camera: [
    { loop: [[3.6, 11], [10, 10.6], [12.6, 6.8], [20, 6.8], [22.4, 10.6], [28.6, 11], [28.6, 25.4], [3.6, 25.4]], w: 2.6, sharp: true },
    { loop: ring(16, 17.6, 4.9, 9), w: 2.5 }, { chip: ring(24.6, 14.2, 1.3, 6) },
  ],
  drop: [
    { line: [[16, 3], [16, 16]], w: 3.4 }, { line: [[9.6, 10.6], [16, 17.4], [22.4, 10.6]], w: 3.6, sharp: true },
    { chip: [[4, 21.6], [27, 21.6], [29.4, 25.2], [27, 29], [4, 29], [2.4, 25.2]], sharp: true },
  ],
  light: [
    { chip: [[16, 11.4], [19.4, 14.8], [19, 21.6], [16, 25.8], [13, 21.6], [12.6, 14.8]] },
    { loop: [[13, 14], [7.4, 8], [2.8, 9.4], [3.6, 14.6], [9.6, 17.2]], w: 2.1 }, { loop: [[19, 14], [24.6, 8], [29.2, 9.4], [28.4, 14.6], [22.4, 17.2]], w: 2.1 },
    { line: [[14.6, 10.6], [12.6, 5.6]], w: 1.8 }, { line: [[17.4, 10.6], [19.4, 5.6]], w: 1.8 },
    { line: [[9.4, 23.4], [6.4, 25.6]], w: 2 }, { line: [[22.6, 23.4], [25.6, 25.6]], w: 2 }, { line: [[16, 28.2], [16, 30.6]], w: 2 },
  ],
  boat: [
    { chip: [[2.6, 20.4], [9, 21.8], [16, 22.2], [23, 21.8], [29.4, 20.4], [25.6, 25.6], [20, 27.8], [12, 27.8], [6.4, 25.6]] },
    { line: [[15, 21], [15, 3.4]], w: 2.2 }, { loop: [[16.6, 5], [23, 9.4], [25.6, 16.6], [16.8, 17.4]], w: 2.2 },
  ],
  leaf: [
    { loop: [[5.6, 26.4], [5.2, 16.4], [10.6, 8], [20, 4.4], [28, 4], [27.4, 12.4], [23.4, 21], [15.6, 26.4]], w: 2.5 },
    { line: [[3, 29.4], [11, 21], [21.6, 10.4]], w: 2.2 }, { line: [[13.4, 18.6], [13.6, 13]], w: 1.9 }, { line: [[14.8, 17.4], [20.8, 17.6]], w: 1.9 },
  ],
  bell: [
    { loop: [[5, 24.4], [8.4, 20.6], [9, 12.8], [12.4, 7.8], [16, 6.8], [19.6, 7.8], [23, 12.8], [23.6, 20.6], [27, 24.4]], w: 2.6 },
    { chip: ring(16, 28, 2.4, 7, 2) }, { line: [[16, 6.4], [16, 2.6]], w: 2.6 },
  ],
  speech: [
    { loop: [[4, 6.6], [28.2, 5.4], [28.6, 20.6], [16.4, 21.6], [9.8, 28.2], [10.2, 21.8], [3.6, 21.2]], w: 2.5, sharp: true },
    { line: [[9.4, 11.4], [22.8, 10.8]], w: 2.1 }, { line: [[9.4, 16], [18.4, 15.8]], w: 2.1 },
  ],
  cog: [
    { loop: Array.from({ length: 28 }, (_, i): Pt => { const a = (i / 28) * Math.PI * 2 - 0.2, r = i % 4 < 2 ? 13.4 : 9.6; return [16 + Math.cos(a) * r, 16 + Math.sin(a) * r]; }), w: 2.4, sharp: true },
    { loop: ring(16, 16, 3.6, 7), w: 2.2 },
  ],
  sound: [
    { chip: [[3.4, 12], [8.6, 11.8], [16, 5.2], [16.4, 26.8], [8.6, 20.4], [3.6, 20.2]], sharp: true },
    { line: [[20.4, 11.6], [22.6, 16], [20.4, 20.4]], w: 2.3 }, { line: [[24.4, 7.4], [28.4, 16], [24.4, 24.6]], w: 2.3 },
  ],
  mute: [
    { chip: [[3.4, 12], [8.6, 11.8], [16, 5.2], [16.4, 26.8], [8.6, 20.4], [3.6, 20.2]], sharp: true },
    { line: [[20.8, 12], [28.6, 20.4]], w: 2.4 }, { line: [[28.4, 11.8], [20.8, 20.4]], w: 2.4 },
  ],
  key: [
    { loop: ring(9.6, 11, 5.8, 9), w: 2.7 }, { line: [[13.8, 15], [27.6, 28]], w: 2.9 }, { line: [[22.4, 23], [26, 19.2]], w: 2.6 }, { line: [[18.2, 19.2], [21, 16.2]], w: 2.4 },
  ],
  thread: [
    { chip: [[8, 4], [24, 4], [22.4, 8], [9.6, 8]], sharp: true }, { chip: [[9.6, 24], [22.4, 24], [24, 28], [8, 28]], sharp: true },
    { line: [[10.4, 10.8], [21.6, 12.2]], w: 2.1 }, { line: [[10.4, 14.4], [21.6, 15.8]], w: 2.1 }, { line: [[10.4, 18], [21.6, 19.4]], w: 2.1 }, { line: [[10.4, 21.4], [21.6, 22.4], [26.6, 19.4], [28.6, 13.4]], w: 2 },
  ],
  isle: [
    { chip: [[2.4, 21.4], [7.6, 18.4], [15, 17], [23.6, 18.2], [29.6, 21.4], [22, 23.4], [10, 23.4]] },
    { line: [[15.8, 17.4], [16.6, 11.4]], w: 2.4 }, { loop: [[16.8, 12.4], [10.8, 11.6], [10.6, 6.4], [15.6, 3.2], [21.4, 4.6], [23.2, 9.4], [20.6, 12]], w: 2.3 },
    { line: [[6, 27.6], [11, 26.4], [16, 27.6]], w: 2 }, { line: [[18.4, 27.6], [22.4, 26.4], [26.4, 27.6]], w: 2 },
  ],
  letter: [
    { loop: [[3.6, 7.6], [28.2, 6.8], [28.8, 24.8], [4, 25.4]], w: 2.5, sharp: true }, { line: [[4.6, 8.8], [16.4, 17.4], [27.4, 8]], w: 2.3, sharp: true },
  ],
  friend: [
    { chip: [[2.6, 10.6], [3.4, 6.6], [6.6, 6.4], [8.4, 8.4], [12.4, 8.4], [14.2, 6.4], [17.4, 6.6], [18.2, 10.6], [18.8, 16.4], [16.6, 21.6], [10.4, 24.4], [4.2, 21.6], [2, 16.4]], sharp: true },
    { loop: [[21, 14.4], [22.2, 13], [24, 14.4], [26.6, 14.4], [28.4, 13], [30, 14.4], [30.4, 19.6], [28.6, 24.4], [24.6, 26.4], [20.6, 24.6]], w: 2 },
    { chip: ring(24, 19, 1.1, 5) }, { chip: ring(28, 19, 1.1, 5) },
  ],
  pack: [
    { loop: [[5.4, 12.6], [16, 11.2], [26.6, 12.6], [27.4, 26.6], [16, 28.4], [4.6, 26.6]], w: 2.5 }, { line: [[10.4, 12], [11, 5.4], [16, 3.6], [21, 5.4], [21.6, 12]], w: 2.4 },
    { line: [[5, 17.6], [11.6, 20.4], [20.4, 20.4], [27, 17.6]], w: 2.2 }, { chip: [[14, 18.6], [18, 18.6], [18, 24], [14, 24]], sharp: true },
  ],
  close: [{ line: [[6.6, 7], [25.6, 25.4]], w: 3.4 }, { line: [[25.2, 6.6], [6.8, 25.2]], w: 3.4 }],
  back: [{ line: [[19.8, 5.6], [9.8, 16], [20.2, 26.4]], w: 3.4, sharp: true }],
  shuffle: [
    { line: [[3.6, 9.4], [9.6, 9.6], [20.2, 22.4], [25, 22.6]], w: 2.6 }, { line: [[3.6, 22.6], [9.6, 22.4], [20.2, 9.6], [25, 9.4]], w: 2.6 },
    { chip: [[24, 5], [30, 9.6], [24, 14]], sharp: true }, { chip: [[24, 18], [30, 22.6], [24, 27]], sharp: true },
  ],
  go: [{ line: [[9, 23], [23, 9]], w: 3 }, { line: [[12, 8.6], [23.4, 8.6], [23.4, 20]], w: 3, sharp: true }],
  check: [{ line: [[6, 17], [13, 24], [26.4, 8]], w: 3.6, sharp: true }],
  copy: [{ loop: [[5, 9.6], [20, 9], [20.6, 27], [5.4, 27.4]], w: 2.4, sharp: true }, { line: [[11, 5], [26.6, 4.6], [27, 22]], w: 2.4, sharp: true }],
} satisfies Record<string, Mark[]>;
export type IconName = keyof typeof MARKS;

const n = (v: number) => v.toFixed(1);
function run(points: Pt[], closed: boolean, sharp: boolean): Pt[] {
  const at = (i: number) => (closed ? points[(i + points.length) % points.length]! : points[Math.min(points.length - 1, Math.max(0, i))]!);
  const out: Pt[] = [], last = closed ? points.length : points.length - 1;
  for (let i = 0; i < last; i++) {
    const [p, a, b, q] = [at(i - 1), at(i), at(i + 1), at(i + 2)], steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3.1));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, c = (u: number, v: number, w: number, z: number) => (sharp ? v + (w - v) * t : 0.5 * (2 * v + (w - u) * t + (2 * u - 5 * v + 4 * w - z) * t * t + (3 * v - u - 3 * w + z) * t ** 3));
      out.push([c(p[0], a[0], b[0], q[0]), c(p[1], a[1], b[1], q[1])]);
    }
  }
  if (!closed) out.push(points[points.length - 1]!);
  return out;
}

function whittle(mark: Mark, rand: () => number): string {
  const nick = () => (rand() - 0.5) * 0.42, poly = (pts: Pt[]) => `M${pts.map(([x, y]) => `${n(x + nick())} ${n(y + nick())}`).join('L')}Z`;
  if (mark.chip) return poly(run(mark.chip, true, !!mark.sharp));
  const closed = !!mark.loop, pts = run((mark.loop ?? mark.line)!, closed, !!mark.sharp), half = (mark.w ?? 2.4) / 2;
  const side = (s: number) => pts.map((p, i): Pt => {
    const a = pts[closed ? (i - 1 + pts.length) % pts.length : Math.max(0, i - 1)]!, b = pts[closed ? (i + 1) % pts.length : Math.min(pts.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = half * s * (0.9 + rand() * 0.24);
    return [p[0] - ((b[1] - a[1]) / l) * w, p[1] + ((b[0] - a[0]) / l) * w];
  });
  return closed ? poly(side(1)) + poly(side(-1)) : poly([...side(1), ...side(-1).reverse()]);
}

const made = new Map<IconName, string>();
/** Sized in rem, so it grows with the text beside it. */
export function icon(name: IconName, size = 24): SVGSVGElement {
  let art = made.get(name);
  if (!art) {
    const rand = rng(name.length * 97 + name.charCodeAt(0));
    art = MARKS[name].map((m: Mark) => `<path fill-rule='evenodd' d='${whittle(m, rand)}'/>`).join('');
    made.set(name, art);
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 32 32', width: `${size / 16}rem`, height: `${size / 16}rem`, class: 'icon', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  svg.innerHTML = art;
  return svg;
}
export const ICONS = Object.keys(MARKS) as IconName[];
