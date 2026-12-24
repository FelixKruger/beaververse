// Water on the lens, and the dark or the mist you travel through.
import { pane } from './pane.ts';
import { rng } from '../engine/noise.ts';
import { h } from './dom.ts';

/**
 * A sheet of water sliding off. Its trailing edge hangs back in long runnels with round arches between them, and each
 * runnel carries one flat streak of light. The body hangs far below, so it can run off the bottom.
 */
function sheet(seed: number, fill: string, light: string, runs: number, long: number): string {
  const rand = rng(seed), W = 1200;
  let d = '', streaks = '', x = -30;
  while (x < W + 40) {
    const wide = (W / runs) * (0.5 + rand() * 0.9), stem = 12 + rand() * 26, top = 6 + rand() * rand() * long * 0.5, dip = top + long * (0.35 + rand() * 0.65);
    d += `${d ? 'L' : 'M'}${x.toFixed(0)} ${(top + stem / 2).toFixed(0)}Q${x.toFixed(0)} ${top.toFixed(0)} ${(x + stem / 2).toFixed(0)} ${top.toFixed(0)}T${(x + stem).toFixed(0)} ${(top + stem / 2).toFixed(0)}C${(x + stem).toFixed(0)} ${dip.toFixed(0)} ${(x + stem + wide * 0.2).toFixed(0)} ${dip.toFixed(0)} ${(x + stem + wide * 0.5).toFixed(0)} ${dip.toFixed(0)}S${(x + stem + wide).toFixed(0)} ${dip.toFixed(0)} ${(x + stem + wide).toFixed(0)} ${(top + stem).toFixed(0)}`;
    const sx = x + stem * 0.34, len = long * (0.5 + rand() * 1.6);
    streaks += `M${sx.toFixed(0)} ${(top + stem * 0.6).toFixed(0)}l${(stem * 0.2).toFixed(0)} ${(len * 0.3).toFixed(0)}l${(-stem * 0.1).toFixed(0)} ${(len * 0.7).toFixed(0)}l${(-stem * 0.14).toFixed(0)} ${(-len * 0.6).toFixed(0)}Z`;
    x += stem + wide;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 1000" preserveAspectRatio="none"><path d="${d}V1000H-30Z" fill="${fill}"/><path d="${streaks}" fill="${light}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export class Glass {
  readonly el = h('div', { class: 'glass late', 'aria-hidden': 'true' });
  private readonly sheets: HTMLElement[];
  private readonly drops: { el: HTMLElement; from: number; y: number; run: number }[];
  private readonly fog = h('div', { class: 'veil' });
  private wet = -1;
  private veiled = -1;
  private tone = '';

  constructor() {
    const looks = [[3, 'rgba(178,218,224,.32)', 'rgba(255,255,255,.5)', 7, 190], [8, 'rgba(38,98,120,.34)', 'rgba(190,230,232,.34)', 5, 300], [21, 'rgba(206,234,236,.2)', 'rgba(255,255,255,.55)', 9, 420]] as const;
    this.sheets = looks.map(([seed, fill, light, runs, long]) => h('i', { class: 'sheeting', style: `background-image:${sheet(seed, fill, light, innerWidth < innerHeight ? Math.ceil(runs * 0.55) : runs, long)}` }));
    const rand = rng(77);
    this.drops = Array.from({ length: 16 }, () => {
      const size = 9 + rand() * rand() * 26, y = rand() * 78, el = h('i', { class: 'drop', style: `left:${(rand() * 98).toFixed(1)}%;width:${size.toFixed(0)}px;height:${(size * (1.15 + rand() * 0.6)).toFixed(0)}px` });
      return { el, from: 0.2 + rand() * 0.6, y, run: 6 + rand() * 40 };
    });
    this.el.append(...this.sheets, ...this.drops.map((d) => d.el), this.fog);
    this.lens(0);
    this.veil(0);
  }

  lens(wet: number): void {
    const w = Math.min(1, Math.max(0, wet));
    if (w === this.wet) return;
    this.wet = w;
    this.el.classList.toggle('wet', w > 0);
    if (!w) return;
    // The front sheet leaves first and the last one drags.
    this.sheets.forEach((s, i) => { const gone = Math.pow(1 - w, 1.5 - i * 0.34) * 128 - 14; s.style.transform = `translateY(${gone.toFixed(2)}%)`; });
    for (const d of this.drops) {
      const on = Math.min(1, Math.max(0, (d.from + 0.25 - w) * 6)) * Math.min(1, w * 7), ran = Math.max(0, d.from - w) * d.run;
      d.el.style.opacity = on.toFixed(2);
      d.el.style.transform = `translateY(${(((d.y + ran) / 100) * pane.h).toFixed(1)}px)`;
    }
  }

  veil(amount: number, tone: 'dark' | 'mist' = 'dark'): void {
    const a = Math.min(1, Math.max(0, amount));
    if (tone !== this.tone) { this.tone = tone; this.fog.dataset.tone = tone; }
    if (a === this.veiled) return;
    this.veiled = a;
    this.fog.style.opacity = a.toFixed(3);
    this.fog.style.visibility = a ? 'visible' : 'hidden';
  }
}
