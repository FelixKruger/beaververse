// Nothing on the glass has a round corner. Paper, boards and cloth are bitten to shape here, in pairs of scoops,
// because front teeth come in pairs.
import { hashString, rng } from '../engine/noise.ts';
import { finish } from '../engine/slices.ts';

export type Stock = 'paper' | 'sheet' | 'card' | 'board' | 'bare' | 'night' | 'cloth' | 'hollow';
export interface CutLook {
  /** How deep the corners are bitten, in pixels. */
  bite?: number;
  /** A line of running stitch just inside the edge. */
  stitch?: boolean;
  /** One proper mouthful out of a long side. */
  mouthful?: 'left' | 'top';
  seed?: number;
}

const f = (n: number) => n.toFixed(1);
const NS = 'http://www.w3.org/2000/svg';

/** Concave scoops along a straight chord. Going clockwise, sweep 0 curves into the sheet. */
function scoops(ax: number, ay: number, bx: number, by: number, n: number, rand: () => number): string {
  const nx = -(by - ay), ny = bx - ax;
  let out = '', px = ax, py = ay;
  for (let i = 1; i <= n; i++) {
    const t = i === n ? 1 : (i + (rand() - 0.5) * 0.24) / n, ridge = i === n ? 0 : -0.06 - rand() * 0.05;
    const x = ax + (bx - ax) * t + nx * ridge, y = ay + (by - ay) * t + ny * ridge, r = Math.hypot(x - px, y - py) * 0.62;
    out += `A${f(r)} ${f(r)} 0 0 0 ${f(x)} ${f(y)}`;
    px = x; py = y;
  }
  return out;
}

/** A real mouthful: tooth marks round the inside of a half circle. */
function mouth(ax: number, ay: number, bx: number, by: number, rand: () => number): string {
  const mx = (ax + bx) / 2, my = (ay + by) / 2, nx = -(by - ay) / 2, ny = (bx - ax) / 2, n = 6;
  let out = '', px = ax, py = ay;
  for (let i = 1; i <= n; i++) {
    const a = Math.PI * (1 - (i + (i < n ? (rand() - 0.5) * 0.3 : 0)) / n), c = Math.cos(a), s = Math.sin(a) * 0.92;
    const x = i === n ? bx : mx + ((bx - ax) / 2) * c + nx * s, y = i === n ? by : my + ((by - ay) / 2) * c + ny * s, r = Math.hypot(x - px, y - py) * 0.6;
    out += `A${f(r)} ${f(r)} 0 0 0 ${f(x)} ${f(y)}`;
    px = x; py = y;
  }
  return out;
}

/** A closed outline, clockwise from the top left. */
export function chewed(w: number, h: number, seed: number, bite: number, inset = 0, mouthful?: 'left' | 'top'): string {
  const rand = rng(seed), most = Math.min(w, h) * 0.44, l = inset, t = inset, r = w - inset, b = h - inset;
  const corner = Array.from({ length: 4 }, () => [Math.min(most, bite * (0.75 + rand() * 0.7)), Math.min(most, bite * (0.75 + rand() * 0.7)), rand() < 0.45 ? 3 : 2] as const);
  const edge = (ax: number, ay: number, bx: number, by: number) => {
    const len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(len / 52)), nx = -(by - ay) / (len || 1), ny = (bx - ax) / (len || 1);
    let out = '';
    for (let i = 1; i <= n; i++) { const k = i / n, off = i === n ? 0 : rand() * 1.1; out += `L${f(ax + (bx - ax) * k + nx * off)} ${f(ay + (by - ay) * k + ny * off)}`; }
    return out;
  };
  const [tl, tr, br, bl] = corner as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
  let d = `M${f(l + tl[0])} ${f(t)}`;
  if (mouthful === 'top') { const m = w / 2; d += `${edge(l + tl[0], t, m - 27, t)}${mouth(m - 27, t, m + 27, t, rand)}${edge(m + 27, t, r - tr[0], t)}`; }
  else d += edge(l + tl[0], t, r - tr[0], t);
  d += scoops(r - tr[0], t, r, t + tr[1], tr[2], rand) + edge(r, t + tr[1], r, b - br[1]) + scoops(r, b - br[1], r - br[0], b, br[2], rand) + edge(r - br[0], b, l + bl[0], b) + scoops(l + bl[0], b, l, b - bl[1], bl[2], rand);
  if (mouthful === 'left') { const m = b - Math.min(170, h * 0.3); d += `${edge(l, b - bl[1], l, m + 24)}${mouth(l, m + 24, l, m - 24, rand)}${edge(l, m - 24, l, t + tl[1])}`; }
  else d += edge(l, b - bl[1], l, t + tl[1]);
  return `${d}${scoops(l, t + tl[1], l + tl[0], t, tl[2], rand)}Z`;
}

const looks = new WeakMap<Element, { stock: Stock; look: CutLook; svg: SVGSVGElement; w: number; h: number }>();

function draw(el: HTMLElement, w = el.offsetWidth, h = el.offsetHeight): void {
  const s = looks.get(el);
  if (!s || !w || !h || (s.w === w && s.h === h)) return;
  s.w = w; s.h = h;
  const { stock, look } = s, seed = look.seed ?? 1, tall = Math.min(h, 60);
  const bite = look.bite ?? (stock === 'sheet' ? 22 : 5 + tall * 0.13);
  const whole = chewed(w, h, seed, bite, 0, look.mouthful);
  const p = (d: string, cls: string, more = '') => `<path d="${d}" class="${cls}"${more}/>`;
  let out = '';
  if (stock === 'board' || stock === 'bare') out = p(whole, 'under', ' transform="translate(0 3)"') + p(whole, 'pale') + p(chewed(w, h, seed, bite * 1.28 + 2, 1.6), stock === 'board' ? 'grain' : 'plank');
  else if (stock === 'night') out = p(whole, 'dark');
  else if (stock === 'hollow') out = p(whole, 'hollow');
  else out = p(whole, 'under', ' transform="translate(0 2.5)"') + p(whole, stock === 'cloth' ? 'weave' : stock === 'card' ? 'card' : 'fibre');
  if (look.stitch) out += p(chewed(w, h, seed, bite + 1, 6), 'stitch');
  s.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.svg.innerHTML = out;
}

const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((all) => {
  // Measure them all before the first one is redrawn.
  const sizes = all.map(({ target }) => target as HTMLElement).map((el) => [el, el.offsetWidth, el.offsetHeight] as const);
  for (const [el, w, h] of sizes) draw(el, w, h);
});


/** Give an element a body. It keeps its shape as its words grow. */
export function cut<T extends HTMLElement>(el: T, stock: Stock, look: CutLook = {}): T {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', `cut ${stock}`);
  svg.setAttribute('aria-hidden', 'true');
  el.prepend(svg);
  looks.set(el, { stock, look: { ...look, seed: look.seed ?? hashString(el.textContent || stock) }, svg, w: 0, h: 0 });
  watch?.observe(el);
  return el;
}

/** Two tiles, drawn once: paper pulp and walnut. */
function tile(size: number, base: string, paint: (c: CanvasRenderingContext2D, rand: () => number) => void): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * 2;
  const c = canvas.getContext('2d');
  if (!c) return '';
  c.scale(2, 2);
  c.fillStyle = base;
  c.fillRect(0, 0, size, size);
  paint(c, rng(size));
  return canvas.toDataURL();
}

function pulp(size: number, base: string, dark: string, light: string): string {
  return tile(size, base, (c, rand) => {
    for (let i = 0; i < 900; i++) {
      const x = rand() * size, y = rand() * size, a = rand() * Math.PI, l = 2 + rand() * rand() * 15, bend = (rand() - 0.5) * 6;
      c.strokeStyle = rand() < 0.55 ? dark : light;
      c.globalAlpha = 0.05 + rand() * 0.16;
      c.lineWidth = 0.4 + rand() * 0.7;
      // Drawn nine times, so fibres that cross an edge come back in on the other side.
      for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
        if (x + ox < -20 || x + ox > size + 20 || y + oy < -20 || y + oy > size + 20) continue;
        c.beginPath();
        c.moveTo(x + ox, y + oy);
        c.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.5 - Math.sin(a) * bend, y + oy + Math.sin(a) * l * 0.5 + Math.cos(a) * bend, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
        c.stroke();
      }
    }
  });
}

function grain(size: number, base: string, dark: string, light: string): string {
  return tile(size, base, (c, rand) => {
    for (let i = 0; i < 62; i++) {
      const y = (i / 62) * size + rand() * 3, a = 1 + rand() * 2.4, b = rand() * 1.2, p = rand() * 7;
      c.strokeStyle = rand() < 0.6 ? dark : light;
      c.globalAlpha = 0.16 + rand() * 0.3;
      c.lineWidth = 0.5 + rand() * 1.3;
      c.beginPath();
      for (let x = 0; x <= size; x += 6) { const k = (x / size) * Math.PI * 2, yy = y + Math.sin(k + p) * a + Math.sin(k * 3 + p) * b; if (x) c.lineTo(x, yy); else c.moveTo(x, yy); }
      c.stroke();
    }
  });
}

const SIZE = 220, rolls: Record<string, string> = {};
const ROLLS: Record<string, () => string> = {
  'nl-fibre': () => pulp(SIZE, '#ecdab4', '#a98753', '#fff3d6'), 'nl-card': () => pulp(SIZE, '#dcc494', '#96733f', '#f5e3b8'), 'nl-weave': () => pulp(SIZE, '#343c78', '#20264f', '#5964ac'),
  'nl-grain': () => grain(SIZE, '#4a2d1d', '#2a170e', '#6e4730'), 'nl-plank': () => grain(SIZE, '#c4945e', '#94683d', '#dfb67e'),
};
/** Make the paper, cloth and wood ahead of time, one roll at a go. */
export function* makeRolls(): Generator<void> { for (const [id, make] of Object.entries(ROLLS)) { rolls[id] ??= make(); yield; } }

/** The patterns every cut piece is filled from. One hidden drawing for the whole page. */
export function stockroom(): SVGSVGElement {
  finish(makeRolls());
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'stockroom');
  svg.setAttribute('aria-hidden', 'true');
  const roll = ([id, href]: [string, string]) => `<pattern id="${id}" width="${SIZE}" height="${SIZE}" patternUnits="userSpaceOnUse"><image href="${href}" width="${SIZE}" height="${SIZE}"/></pattern>`;
  svg.innerHTML = `<defs>${Object.entries(rolls).map(roll).join('')}</defs>`;
  return svg;
}
