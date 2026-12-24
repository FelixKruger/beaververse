// The small talk of the town: a paper tag on a string, a line that fades, and grey words you may take.
import { pane } from './pane.ts';
import type { Prompt, UiEvents } from './contract.ts';
import { cut } from './cut.ts';
import { clamp, h } from './dom.ts';
import type { Bounds } from './tags.ts';
import { HUD } from './words.ts';

const GHOST_SECONDS = 14;

export class Notes {
  /** Things tied to a place on the screen. */
  readonly pinned = h('div', { class: 'pinned late' });
  /** Things that sit at the lower middle. */
  readonly low = h('div', { class: 'low late' });
  private readonly on: UiEvents;
  private readonly twine: SVGSVGElement;
  private readonly spoken = h('div', { class: 'line', role: 'status' });
  private readonly grey: HTMLButtonElement;
  private readonly greyText = h('span');
  private tag: HTMLElement | null = null;
  private now: Prompt | null = null;
  private sig = '';
  private dismissed = '';
  private side = -1;
  private lineTimer = 0;
  private ghostTimer = 0;
  ghostText: string | null = null;

  constructor(on: UiEvents) {
    this.on = on;
    this.pinned.innerHTML = '<svg class="twine" aria-hidden="true"><path class="shade"/><path/></svg>';
    this.twine = this.pinned.firstChild as SVGSVGElement;
    this.grey = h('button', { class: 'grey', type: 'button', onclick: () => this.take(true) }, this.greyText, h('kbd', { class: 'keys' }, HUD.take), h('kbd', { class: 'taps' }, HUD.tap));
    cut(this.grey, 'night', { bite: 7, seed: 12 });
    cut(this.spoken, 'night', { bite: 8, seed: 7 });
    this.grey.hidden = true;
    this.spoken.classList.add('gone');
    this.low.append(this.spoken, this.grey);
  }

  get prompting(): boolean { return this.tag !== null; }

  prompt(p: Prompt | null, area: Bounds, keep: Bounds[]): void {
    if (!p) { this.dismissed = ''; this.drop(); return; }
    if (p.key === this.dismissed) return;
    const sig = JSON.stringify([p.key, p.text, p.small, p.choices, !p.at]);
    if (sig !== this.sig) { this.drop(true); this.build(p); this.sig = sig; }
    this.now = p;
    // It is laid out with the rest of the page and then put in its place, before anybody has seen it.
    if (p.at) { this.where = [p.at, area, keep]; if (this.size.w) this.place(...this.where); }
  }

  private size = { w: 0, h: 0 };
  private where: [{ x: number; y: number }, Bounds, Bounds[]] | null = null;
  private readonly watch = new ResizeObserver(([e]) => {
    if (!e || e.target !== this.tag) return;
    this.size = { w: this.tag.offsetWidth, h: this.tag.offsetHeight };
    if (this.now?.at && this.where && this.size.w) this.place(...this.where);
  });

  private build(p: Prompt): void {
    const inside = h('div', { class: 'in' }, h('p', { class: 'text' }, p.text), p.small ? h('p', { class: 'small' }, p.small) : null), tag = h('div', { class: 'note', role: 'group', 'aria-label': p.text }, inside);
    if (p.choices.length) {
      inside.append(h('div', { class: 'choices' }, ...p.choices.map((c, i) => {
        const b = h('button', { type: 'button', class: c.quiet ? 'quiet' : i ? 'slip' : 'peg', onclick: () => this.pick(i) }, h('span', {}, c.label), h('kbd', { class: 'keys' }, i ? String(i + 1) : 'E'));
        return c.quiet ? b : cut(b, i ? 'card' : 'board', { seed: 20 + i });
      })));
    }
    cut(tag, 'paper', { bite: 13, seed: p.key.length * 7 + p.text.length });
    if (p.at) { tag.classList.add('tied'); tag.prepend(h('i', { class: 'eye' })); this.pinned.append(tag); } else this.low.prepend(tag);
    this.tag = tag;
    this.side = -1;
    this.size = { w: 0, h: 0 };
    this.watch.disconnect(); this.watch.observe(tag);
  }

  /** Beside the thing, not on it, and never where the thumbs or the middle of the picture are if that can be helped. */
  private place(at: { x: number; y: number }, area: Bounds, keep: Bounds[]): void {
    const tag = this.tag!, { w, h: hh } = this.size, W = pane.w, H = pane.h, gap = Math.min(64, W * 0.09);
    const spots = [[at.x + gap, at.y - hh * 0.55], [at.x - gap - w, at.y - hh * 0.55], [at.x - w / 2, at.y - hh - gap], [at.x - w / 2, at.y + gap]] as const;
    const overlap = (x: number, y: number, b: Bounds) => Math.max(0, Math.min(x + w, b.r) - Math.max(x, b.l)) * Math.max(0, Math.min(y + hh, b.b) - Math.max(y, b.t));
    const middle: Bounds = { l: W * 0.36, r: W * 0.64, t: H * 0.3, b: H * 0.6 };
    let best = 0, cost = Infinity, bx = 0, by = 0;
    for (const [i, [sx, sy]] of spots.entries()) {
      const x = clamp(sx, area.l, area.r - w), y = clamp(sy, area.t, area.b - hh);
      const covers = overlap(x, y, { l: at.x - 26, r: at.x + 26, t: at.y - 26, b: at.y + 26 });
      const c = Math.hypot(x - sx, y - sy) + covers * 0.4 + overlap(x, y, middle) * 0.012 + keep.reduce((s, b) => s + overlap(x, y, b), 0) * 0.05 - (i === this.side ? 60 : 0);
      if (c < cost) { cost = c; best = i; bx = x; by = y; }
    }
    if (best !== this.side) { this.side = best; tag.dataset.side = String(best); }
    tag.style.transform = `translate(${bx.toFixed(1)}px,${by.toFixed(1)}px)`;
    // From the eyelet to the thing, with a little slack in it.
    const ex = best === 0 ? bx + 12 : best === 1 ? bx + w - 12 : bx + w / 2, ey = best === 2 ? by + hh - 11 : best === 3 ? by + 11 : by + hh / 2;
    const d = `M${ex.toFixed(1)} ${ey.toFixed(1)}Q${((ex + at.x) / 2).toFixed(1)} ${(Math.max(ey, at.y) + 9 + Math.hypot(ex - at.x, ey - at.y) * 0.1).toFixed(1)} ${at.x.toFixed(1)} ${at.y.toFixed(1)}`;
    for (const path of this.twine.children) path.setAttribute('d', d);
    this.twine.classList.add('on');
  }

  private drop(swap = false): void {
    if (!this.tag) return;
    const old = this.tag;
    this.tag = null; this.now = null; this.sig = '';
    this.twine.classList.remove('on');
    if (swap || !old.classList.contains('tied')) { old.remove(); return; }
    old.classList.add('gone');
    old.inert = true;
    setTimeout(() => old.remove(), 200);
  }

  /** True if there was such a choice. */
  pick(n: number): boolean {
    const p = this.now, c = p?.choices[n];
    if (!p || !c) return false;
    this.on.choose(p.key, c.id);
    return true;
  }
  /** Escape. A quiet choice is a no, so that is what it means when there is one. */
  dismiss(): void {
    const p = this.now;
    if (!p) return;
    const quiet = p.choices.findIndex((c) => c.quiet);
    this.dismissed = p.key;
    this.drop();
    if (quiet >= 0) this.on.choose(p.key, p.choices[quiet]!.id);
  }

  ghost(text: string | null): void {
    if (text === this.ghostText) return;
    this.ghostText = text;
    clearTimeout(this.ghostTimer);
    if (text) { this.greyText.textContent = text; this.ghostTimer = window.setTimeout(() => this.take(false), GHOST_SECONDS * 1000); }
    this.grey.hidden = !text;
  }
  take(yes: boolean): void {
    if (!this.ghostText) return;
    this.ghost(null);
    this.on.ghost(yes);
  }

  line(text: string, seconds = 2.6 + text.length * 0.055): void {
    clearTimeout(this.lineTimer);
    const old = this.spoken.lastChild;
    if (old?.nodeType === Node.TEXT_NODE) old.remove();
    this.spoken.append(text);
    this.spoken.classList.toggle('gone', !text);
    if (text) this.lineTimer = window.setTimeout(() => this.spoken.classList.add('gone'), seconds * 1000);
  }
}
