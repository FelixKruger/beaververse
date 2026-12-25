// Two quiet things at the top of the picture: the name of a part of the valley, once and big, and one line that says what to do now.
import { h } from './dom.ts';
import { cut } from './cut.ts';

export class Banner {
  readonly el = h('div', { class: 'zone-name', 'aria-live': 'polite', hidden: true });
  private timer = 0;
  show(name: string, line: string): void {
    clearTimeout(this.timer);
    this.el.replaceChildren(h('b', {}, name), h('span', {}, line));
    this.el.hidden = false; this.el.classList.remove('leaving', 'come'); void this.el.offsetWidth; this.el.classList.add('come');
    this.timer = window.setTimeout(() => { this.el.classList.add('leaving'); this.timer = window.setTimeout(() => { this.el.hidden = true; }, 1400); }, 4200);
  }
  hide(): void { clearTimeout(this.timer); this.el.hidden = true; }
}

/** What stands under the line while you do it. */
export type Meter =
  | { k: 'dots'; of: number; n: number }
  /** A rhythm: when each beat falls, how many you have, and where the one that is playing is now. */
  | { k: 'beat'; beats: readonly number[]; n: number; now: number }
  /** Somewhere between too low and too high. */
  | { k: 'dial'; at: number; want: number; near: number; low: string; high: string }
  | { k: 'bar'; n: number; of: string };

export class Guide {
  readonly el = h('div', { class: 'guide', role: 'status', hidden: true });
  private readonly line = h('p');
  private readonly meter = h('div', { class: 'meter' });
  private sig = '';
  private said = '';
  constructor() { this.el.append(this.line, this.meter); cut(this.el, 'night', { bite: 8, seed: 31 }); }

  /** Null puts it away. `quiet` keeps only the meter. */
  show(text: string | null, meter: Meter | null, quiet = false): void {
    if (text === null && !meter) { if (!this.el.hidden) this.el.hidden = true; this.sig = ''; this.said = ''; return; }
    this.el.hidden = false;
    this.el.classList.toggle('quiet', quiet || text === null);
    if (text !== null && text !== this.said) { this.said = text; this.line.textContent = text; }
    const sig = JSON.stringify(meter);
    if (sig === this.sig) return;
    this.sig = sig;
    this.meter.hidden = !meter;
    if (!meter) { this.meter.replaceChildren(); return; }
    this.meter.dataset.k = meter.k;
    if (meter.k === 'dots') this.meter.replaceChildren(...Array.from({ length: meter.of }, (_, i) => h('i', { class: i < meter.n ? 'on' : '' })));
    if (meter.k === 'beat') {
      const long = Math.max(1, meter.beats[meter.beats.length - 1] ?? 1);
      this.meter.replaceChildren(...meter.beats.map((b, i) => h('i', { class: `${i < meter.n ? 'on' : ''}${Math.abs(meter.now - b) < 0.22 ? ' now' : ''}`, style: `left:${(8 + (b / long) * 84).toFixed(1)}%` })));
    }
    if (meter.k === 'dial') this.meter.replaceChildren(h('small', {}, meter.low), h('span', {}, h('em', { style: `left:${((meter.want - meter.near) * 100).toFixed(1)}%;width:${(meter.near * 200).toFixed(1)}%` }), h('i', { class: Math.abs(meter.at - meter.want) <= meter.near ? 'on' : '', style: `left:${(Math.min(1, Math.max(0, meter.at)) * 100).toFixed(1)}%` })), h('small', {}, meter.high));
    if (meter.k === 'bar') this.meter.replaceChildren(h('span', {}, h('em', { style: `left:0;width:${Math.round(meter.n * 100)}%` })), h('small', {}, meter.of));
  }
}
