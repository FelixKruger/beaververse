// The valley on paper. It is drawn from the land itself, the same numbers the feet use: every line on it is a real slope, and every blue is real water.
// What you have not seen is cloud. Tap a place and your light leads you there.
import { h } from './dom.ts';
import { cut } from './cut.ts';
import { MAP_WORDS as W } from '../quest/words.ts';
import { groundHeight } from '../../shared/plan.ts';
import { waterAt } from '../../shared/valley.ts';
import { ROADS, zonesAt } from '../../shared/wilds.ts';
import { wildAt } from '../../shared/slope.ts';
import type { ZoneId } from '../../shared/wilds.ts';
import { FOG, seenIn } from '../../shared/quest.ts';

export type PinKind = 'made' | 'free' | 'place' | 'ask' | 'todo' | 'done' | 'sling' | 'home' | 'town' | 'friend' | 'you';
export interface Pin { id: string; kind: PinKind; x: number; z: number; name: string; what: string; yaw?: number; /** Nobody has told you what it is yet. */ hidden?: boolean }
export interface MapData { pins: Pin[]; fog: string; zones: { name: string; x: number; z: number; seen: boolean }[]; lead: string | null }

const WEST = -330, NORTH = -66, WIDE = 660, TALL = 760, PX = 1.5;
const TINT: Record<ZoneId, [number, number, number]> = { longgrass: [226, 214, 140], sogwood: [150, 184, 172], redleaf: [226, 152, 108], olddam: [214, 196, 164], whitetooth: [236, 238, 242], windysteps: [190, 210, 150], drop: [240, 214, 178] };
const breath = () => new Promise<void>((ok) => { requestAnimationFrame(() => setTimeout(ok, 0)); });

let sheet: Promise<HTMLCanvasElement> | null = null;
/** Drawn once, a few rows at a time, so nobody waits for it. */
export function drawValley(): Promise<HTMLCanvasElement> {
  return (sheet ??= (async () => {
    const step = 4, nx = WIDE / step + 2, nz = TALL / step + 2, land = new Float32Array(nx * nz), wet = new Float32Array(nx * nz), tint = new Float32Array(nx * nz * 3);
    let start = performance.now();
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = WEST + i * step, z = NORTH + j * step, k = j * nx + i, y = groundHeight(x, z), w = waterAt(x, z);
        land[k] = y; wet[k] = w === null ? 0 : 1;
        const zones = zonesAt(x, z), town = Math.max(0, 1 - Math.hypot(x, z - 6) / 74), c = [228, 208, 164];
        for (const id of Object.keys(TINT) as ZoneId[]) for (let n = 0; n < 3; n++) c[n]! += (TINT[id][n]! - c[n]!) * zones[id] * 0.85 * (1 - town);
        tint.set(c, k * 3);
      }
      if (performance.now() - start > 7) { await breath(); start = performance.now(); }
    }
    const w = WIDE * PX, t = TALL * PX, canvas = document.createElement('canvas'), g = canvas.getContext('2d')!; canvas.width = w; canvas.height = t;
    const img = g.createImageData(w, t), at = (a: Float32Array, x: number, y: number, n = 1, o = 0) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = (j * nx + i) * n + o; return (a[k]! * (1 - u) + a[k + n]! * u) * (1 - v) + (a[k + nx * n]! * (1 - u) + a[k + (nx + 1) * n]! * u) * v; };
    let above = new Float32Array(w);
    for (let py = 0; py < t; py++) {
      const row = new Float32Array(w);
      for (let px = 0; px < w; px++) {
        const gx = px / PX / step, gz = py / PX / step, y = at(land, gx, gz), water = at(wet, gx, gz), k = (py * w + px) * 4, dx = y - (px ? row[px - 1]! : y), dz = y - (py ? above[px]! : y);
        row[px] = y;
        const shade = Math.max(-0.5, Math.min(0.42, (-dx * 0.75 - dz * 0.55) * PX * 0.55)), grain = ((px * 7919 + py * 104729) % 97) / 97 - 0.5, line = Math.floor(y / 7) !== Math.floor((y - dx) / 7) || Math.floor(y / 7) !== Math.floor((y - dz) / 7), steep = Math.hypot(dx, dz) * PX;
        const ink = line && !(water > 0.5) ? 0.26 : steep > 1.5 && (px + py) % 4 === 0 ? 0.2 : 0;
        for (let n = 0; n < 3; n++) {
          let c = at(tint, gx, gz, 3, n) * (1 + shade) + grain * 7;
          const blue = [104, 146, 158][n]!; if (water > 0.4) c += (blue - c) * Math.min(1, (water - 0.4) * 3) * (water < 0.62 ? 1 : 0.8);
          img.data[k + n] = c * (1 - ink) + [72, 44, 26][n]! * ink;
        }
        img.data[k + 3] = 255;
      }
      above = row;
      if (performance.now() - start > 7) { await breath(); start = performance.now(); }
    }
    g.putImageData(img, 0, 0);
    const X = (x: number) => (x - WEST) * PX, Z = (z: number) => (z - NORTH) * PX;
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [width, color, dash] of [[5.2, 'rgba(250,232,190,.75)', []], [2.1, '#7a4423', [7, 6]]] as [number, string, number[]][]) {
      g.lineWidth = width; g.strokeStyle = color; g.setLineDash(dash);
      for (const l of ROADS) { g.beginPath(); l.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.stroke(); }
    }
    g.setLineDash([]);
    // Little trees and little teeth, by hand, where there are many of them.
    for (let i = 0; i < 520; i++) {
      const x = WEST + ((i * 137.5) % WIDE), z = 90 + ((i * 211.7) % 540), q = zonesAt(x, z), y = groundHeight(x, z);
      if (waterAt(x, z) !== null || !wildAt(x, z)) continue;
      const kind = q.redleaf > 0.55 ? 'maple' : q.sogwood > 0.55 ? 'cap' : q.whitetooth > 0.5 && y < 46 ? 'fir' : q.longgrass > 0.6 && i % 3 === 0 ? 'oak' : null, a = X(x), b = Z(z);
      if (!kind) continue;
      g.strokeStyle = '#5a3a22'; g.lineWidth = 1.1; g.beginPath();
      if (kind === 'fir') { g.moveTo(a - 4, b); g.lineTo(a, b - 10); g.lineTo(a + 4, b); g.moveTo(a, b); g.lineTo(a, b + 3); g.stroke(); continue; }
      g.fillStyle = kind === 'maple' ? 'rgba(178,58,32,.55)' : kind === 'cap' ? 'rgba(120,72,120,.55)' : 'rgba(110,130,60,.5)';
      if (kind === 'cap') { g.arc(a, b - 3, 4.6, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(a, b - 3); g.lineTo(a, b + 4); g.stroke(); } else { g.arc(a, b - 4, 4.4, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(a, b); g.lineTo(a, b + 4); g.stroke(); }
    }
    return canvas;
  })());
}

export class ValleyMap {
  private x = 0; private z = 200; private zoom = 0; private picked: string | null = null;
  private readonly canvas = h('canvas', { class: 'chart' });
  private readonly pins = h('div', { class: 'pins' });
  private readonly names = h('div', { class: 'zone-names' });
  private readonly card = h('div', { class: 'map-card' });
  private readonly box: HTMLElement;
  private paper: HTMLCanvasElement | null = null;
  private readonly read: () => MapData;
  private readonly lead: (pin: Pin) => void;
  private readonly touches = new Map<number, { x: number; y: number }>();
  private moved = 0;
  constructor(read: () => MapData, lead: (pin: Pin) => void) {
    this.read = read; this.lead = lead;
    const by = (k: number, label: string, sign: string) => cut(h('button', { type: 'button', class: 'slip', 'aria-label': label, onclick: () => { this.zoomTo(this.zoom * k); } }, sign), 'card');
    this.box = h('div', { class: 'map-box' }, this.canvas, this.names, this.pins, h('div', { class: 'map-zoom' }, by(1.5, W.closer, '+'), by(1 / 1.5, W.further, '\u2212'), cut(h('button', { type: 'button', class: 'slip', 'aria-label': W.you, onclick: () => { const you = this.read().pins.find((p) => p.kind === 'you'); if (you) { this.x = you.x; this.z = you.z; this.draw(); } } }, '\u25CE'), 'card')), this.card);
    const { box } = this;
    box.addEventListener('pointerdown', (e) => { if ((e.target as Element).closest('button')) { this.pressed = true; addEventListener('pointerup', () => setTimeout(() => { this.pressed = false; }, 0), { once: true }); return; } box.setPointerCapture(e.pointerId); this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.moved = 0; });
    box.addEventListener('pointermove', (e) => {
      const was = this.touches.get(e.pointerId); if (!was) return;
      const others = [...this.touches].filter(([id]) => id !== e.pointerId).map(([, p]) => p), dx = e.clientX - was.x, dy = e.clientY - was.y;
      if (others[0]) { const o = others[0], a = Math.hypot(was.x - o.x, was.y - o.y), b = Math.hypot(e.clientX - o.x, e.clientY - o.y); if (a > 10) this.zoom = this.fit(this.zoom * (b / a)); }
      this.x -= (dx / this.zoom) * (others.length ? 0.5 : 1); this.z -= (dy / this.zoom) * (others.length ? 0.5 : 1); this.moved += Math.hypot(dx, dy);
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.draw();
    });
    for (const t of ['pointerup', 'pointercancel']) box.addEventListener(t, (e) => { const mine = this.touches.delete((e as PointerEvent).pointerId); if (mine && t === 'pointerup' && this.moved < 7) this.pick(null); });
    box.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomTo(this.zoom * Math.exp(-e.deltaY * 0.0016)); }, { passive: false });
    new ResizeObserver(() => this.draw()).observe(box);
  }
  /** Its size on the page, whatever the sheet it lies on is doing while it slides in. */
  private size(): { width: number; height: number } { return { width: this.box.clientWidth, height: this.box.clientHeight }; }
  private fit(z: number): number { const r = this.size(), all = Math.min(r.width / WIDE, r.height / TALL) || 0.5; return Math.min(4.5, Math.max(all, z)); }
  private zoomTo(z: number): void { this.zoom = this.fit(z); this.draw(); }

  open(): Node[] {
    const you = this.read().pins.find((p) => p.kind === 'you');
    this.picked = null;
    requestAnimationFrame(() => { const r = this.size(); this.zoom = this.fit(Math.max(r.width / 420, r.height / 420)); if (you) { this.x = you.x; this.z = you.z + r.height / this.zoom * 0.22; } this.draw(); });
    if (!this.paper) { this.card.textContent = W.drawing; void drawValley().then((c) => { this.paper = c; this.pick(null); }); } else this.pick(null);
    return [this.box];
  }
  /** Somebody walked, or a door opened. */
  refresh(): void { if (this.box.isConnected && !this.pressed) this.draw(); }
  /** A finger or the mouse is down on one of its buttons. */
  private pressed = false;

  private pick(id: string | null): void {
    this.picked = id;
    const pin = this.read().pins.find((p) => p.id === id);
    if (!pin) this.card.replaceChildren(h('p', { class: 'dim' }, W.how));
    else {
      const go = pin.kind === 'you' ? null : cut(h('button', { type: 'button', class: 'peg', onclick: () => this.lead(pin) }, h('span', {}, W.go)), 'board');
      this.card.replaceChildren(h('div', {}, h('b', {}, pin.name), h('p', {}, pin.what)), ...(go ? [go] : []));
    }
    this.draw();
  }

  private draw(): void {
    const r = this.size();
    if (!r.width || !this.zoom) return;
    const { zoom } = this, halfW = r.width / 2 / zoom, halfH = r.height / 2 / zoom, keep = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
    this.x = keep(this.x, WEST + halfW, WEST + WIDE - halfW); this.z = keep(this.z, NORTH + halfH, NORTH + TALL - halfH);
    const px = Math.min(2, devicePixelRatio), c = this.canvas, g = c.getContext('2d')!, d = this.read(), X = (x: number) => (x - this.x) * zoom + r.width / 2, Z = (z: number) => (z - this.z) * zoom + r.height / 2;
    if (c.width !== Math.round(r.width * px) || c.height !== Math.round(r.height * px)) { c.width = Math.round(r.width * px); c.height = Math.round(r.height * px); }
    g.setTransform(px, 0, 0, px, 0, 0); g.fillStyle = '#e7d3a4'; g.fillRect(0, 0, r.width, r.height);
    if (this.paper) g.drawImage(this.paper, X(WEST), Z(NORTH), WIDE * zoom, TALL * zoom);
    // The fog: a small picture of squares, blown up until it is soft.
    const fog = document.createElement('canvas'), f = fog.getContext('2d')!, pad = 2; fog.width = FOG.wide + pad * 2; fog.height = FOG.tall + pad * 2;
    const img = f.createImageData(fog.width, fog.height);
    for (let j = 0; j < fog.height; j++) for (let i = 0; i < fog.width; i++) { const a = i - pad, b = j - pad, inside = a >= 0 && b >= 0 && a < FOG.wide && b < FOG.tall, town = Math.hypot(FOG.west + (a + 0.5) * FOG.cell, FOG.north + (b + 0.5) * FOG.cell) < 70, seen = town || (inside && seenIn(d.fog, b * FOG.wide + a)); img.data.set([238, 224, 190, seen ? 0 : 232], (j * fog.width + i) * 4); }
    f.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.filter = `blur(${(4 * Math.sqrt(zoom)).toFixed(1)}px)`;
    g.drawImage(fog, X(FOG.west - pad * FOG.cell), Z(FOG.north - pad * FOG.cell), fog.width * FOG.cell * zoom, fog.height * FOG.cell * zoom); g.filter = 'none';
    // A worn edge.
    const edge = g.createRadialGradient(r.width / 2, r.height / 2, Math.min(r.width, r.height) * 0.45, r.width / 2, r.height / 2, Math.max(r.width, r.height) * 0.72); edge.addColorStop(0, 'rgba(90,50,20,0)'); edge.addColorStop(1, 'rgba(90,50,20,.34)'); g.fillStyle = edge; g.fillRect(0, 0, r.width, r.height);
    const out = (x: number, z: number) => X(x) < -30 || X(x) > r.width + 30 || Z(z) < -30 || Z(z) > r.height + 30;
    this.names.replaceChildren(...d.zones.filter((q) => !out(q.x, q.z)).map((q) => h('span', { class: q.seen ? '' : 'far', style: `left:${X(q.x).toFixed(1)}px;top:${Z(q.z).toFixed(1)}px` }, q.name)));
    this.pins.replaceChildren(...d.pins.filter((p) => !out(p.x, p.z)).map((p) => h('button', { type: 'button', class: `pin ${p.kind}${p.id === this.picked ? ' picked' : ''}${p.id === d.lead ? ' lead' : ''}${zoom > 1.5 && p.kind === 'place' ? ' named' : ''}`, 'data-name': p.name, 'aria-label': p.name, style: `left:${X(p.x).toFixed(1)}px;top:${Z(p.z).toFixed(1)}px${p.yaw === undefined ? '' : `;--yaw:${(Math.PI - p.yaw).toFixed(2)}rad`}`, onclick: () => this.pick(p.id) }, h('i'))));
  }
}
