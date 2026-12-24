// Who is who. Names stand over heads, slide politely along the edges, and keep out of the middle of the picture.
import { pane } from './pane.ts';
import type { Tag } from './contract.ts';
import { cut } from './cut.ts';
import { clamp, h } from './dom.ts';
import { TAGS } from './words.ts';

/** People are paper, agents are indigo cloth, and the town's own are bare wood. */
const STOCK = { person: 'paper', companion: 'cloth', town: 'bare' } as const;

interface Held { el: HTMLElement; who: HTMLElement; name: HTMLElement; kind: HTMLElement; says: HTMLElement; string: HTMLElement; sig: string; w: number; h: number; dx: number; dy: number; seen: number }
export interface Bounds { l: number; t: number; r: number; b: number }
const hits = (a: Bounds, b: Bounds) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

export class Tags {
  readonly el = h('div', { class: 'tags late', 'aria-hidden': 'true' });
  /** Speech is read aloud from here, because the slips themselves never stop moving. */
  readonly heard = h('div', { class: 'aloud', 'aria-live': 'polite' });
  private readonly held = new Map<string, Held>();
  private last: [Tag[], Bounds, Bounds[]] | null = null;
  private readonly watch = new ResizeObserver((all) => {
    const grown = new Set<Held>();
    for (const { target } of all) {
      const el = target as HTMLElement, w = el.offsetWidth, h = el.offsetHeight, e = [...this.held.values()].find((q) => q.el === el);
      if (e && w && h && (w !== e.w || h !== e.h)) { e.w = w; e.h = h; grown.add(e); }
    }
    if (!grown.size || !this.last) return;
    // Place them once more for the same picture, now that their size is known. The others only carry on.
    for (const e of this.held.values()) if (grown.has(e)) e.seen = -9; else if (e.seen === this.round) e.seen--;
    this.round--;
    this.show(...this.last);

  });
  private round = 0;

  private make(id: string, kind0: Tag['kind']): Held {
    const name = h('b'), kind = h('small'), says = h('p'), string = h('i');
    const who = h('div', { class: 'who' }, name, kind), el = h('div', { class: 'tag' }, says, who, string);
    cut(who, STOCK[kind0], { bite: 5, seed: id.length * 31 + (id.charCodeAt(0) || 1) });
    cut(says, 'paper', { bite: 8, seed: id.length * 17 + 3 });
    this.el.append(el);
    const t: Held = { el, who, name, kind, says, string, sig: '', w: 0, h: 0, dx: 0, dy: 0, seen: 0 };
    this.held.set(id, t);
    this.watch.observe(el);
    return t;
  }

  /** `keep` is where the other furniture is. */
  show(list: Tag[], area: Bounds, keep: Bounds[]): void {
    this.round++;
    const W = pane.w, H = pane.h, small = Math.min(W, H) < 500;
    const middle: Bounds = { l: W * (small ? 0.3 : 0.34), r: W * (small ? 0.7 : 0.66), t: H * (small ? 0.36 : 0.32), b: H * 0.55 };
    const placed: Bounds[] = [...keep];
    const near = [...list].sort((a, b) => (b.says ? 1 : 0) - (a.says ? 1 : 0) || b.near - a.near).slice(0, small ? 7 : 14);
    // Write what has changed first. The page measures it when it lays itself out, and then they are put in place, before anybody has seen them.
    for (const t of near) if (this.wanted(t)) this.fill(this.held.get(t.id) ?? this.make(t.id, t.kind), t);
    this.last = [list, area, keep];

    for (const t of near) {
      const off = t.x < 0 || t.x > W || t.y < 0 || t.y > H;
      if (!this.wanted(t)) continue;
      const e = this.held.get(t.id)!;
      const k = 0.84 + 0.16 * t.near, w = e.w * k, hh = e.h * k;
      const ax = clamp(t.x, area.l, area.r), ay = clamp(t.y, area.t, area.b);
      const x = clamp(ax - w / 2, area.l, area.r - w), y = clamp(ay - hh - 8, area.t, area.b - hh);
      const box = (bx: number, by: number): Bounds => ({ l: bx, t: by, r: bx + w, b: by + hh });
      let best: [number, number] | null = null, cost = Infinity;
      const tries: [number, number][] = [[x, y], [x, middle.t - hh - 6], [x, middle.b + 4], [middle.l - w - 6, y], [middle.r + 6, y]];
      for (const p of placed) if (hits(box(x, y), p)) tries.push([x, p.t - hh - 4], [x, p.b + 4], [p.l - w - 4, y], [p.r + 4, y]);
      for (const [bx, by] of tries) {
        const cx = clamp(bx, area.l, area.r - w), cy = clamp(by, area.t, area.b - hh), b = box(cx, cy);
        if (hits(b, middle) || placed.some((p) => hits(b, p))) continue;
        const c = Math.hypot(cx - x, cy - y);
        if (c < cost) { cost = c; best = [cx, cy]; }
      }
      // Nowhere decent to stand: better no name than a name across somebody's face.
      if (!best || cost > 190) continue;
      placed.push(box(...best));
      const fresh = e.seen !== this.round - 1, dx = best[0] - (ax - w / 2), dy = best[1] - (ay - hh - 8);
      e.dx = fresh ? dx : e.dx + (dx - e.dx) * 0.2;
      e.dy = fresh ? dy : e.dy + (dy - e.dy) * 0.2;
      e.seen = this.round;
      const px = ax - w / 2 + e.dx, py = ay - hh - 8 + e.dy;
      e.el.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) scale(${k.toFixed(3)})`;
      e.el.classList.toggle('far', off || t.near < 0.3);
      // Moved aside: a thread back to whoever it belongs to.
      const fx = ax - (px + w / 2), fy = ay - (py + hh), reach = Math.hypot(fx, fy);
      e.string.style.cssText = !off && reach > 34 ? `height:${((reach - 6) / k).toFixed(0)}px;transform:rotate(${(Math.atan2(-fx, fy) * 57.3).toFixed(1)}deg)` : 'height:0';
    }
    for (const [id, e] of this.held) {
      const on = e.seen === this.round;
      if (e.el.hidden === on) e.el.hidden = !on;
      if (this.round - e.seen > 600) { this.watch.unobserve(e.el); e.el.remove(); this.held.delete(id); }
    }
  }

  /** Somebody out of sight matters only when they are talking, or when they are yours. */
  private wanted(t: Tag): boolean { return t.near >= 0.1 && (!!t.says || !!t.mine || (t.x >= 0 && t.x <= pane.w && t.y >= 0 && t.y <= pane.h)); }


  private fill(e: Held, t: Tag): void {
    const sig = `${t.name}|${t.kind}|${t.live}|${t.says ?? ''}|${t.mine}`;
    if (sig === e.sig) return;
    const spoke = t.says && !e.sig.includes(`|${t.says}|`);
    e.sig = sig;
    e.el.hidden = false;
    e.el.className = `tag ${t.kind}${t.mine ? ' mine' : ''}`;
    e.name.textContent = t.name;
    // Your own words need no name under them, and neither do the town light's.
    e.who.hidden = !t.name;
    e.kind.textContent = t.kind === 'town' ? (/plonk/i.test(t.name) ? TAGS.wooden : TAGS.town) : t.kind === 'companion' && !/agent/i.test(t.name) ? (t.live ? TAGS.agent : TAGS.firefly) : '';
    // The slip is rebuilt from its last child so the paper behind it stays.
    const old = e.says.lastChild;
    if (old && old.nodeType === Node.TEXT_NODE) old.remove();
    if (t.says) e.says.append(t.says);
    e.says.hidden = !t.says;
    if (spoke && !t.announced && !(t.mine && t.kind === 'person')) this.heard.textContent = t.name ? `${t.name}: ${t.says}` : t.says!;
  }
}
