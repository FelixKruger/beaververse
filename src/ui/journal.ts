// The valley book: things to do, what you know, where you have been, and what is in your pocket. Only you can read it.
import { cut } from './cut.ts';
import { h } from './dom.ts';
import { BOOK_WORDS as W } from '../quest/words.ts';

export interface JournalData {
  open: { id: string; name: string; now: string; step: number; of: number; where: string; follow: boolean; aside: boolean }[];
  know: string[]; clues: number;
  been: { name: string; line: string; places: { name: string; seen: boolean }[] }[];
  pocket: { id: string; name: string; line: string; from: string; worn: boolean; saying: string; shown: boolean; picture: string | null }[];
  touch: boolean;
}
export type JournalDo = (what: 'follow' | 'drop' | 'wear' | 'put' | 'show' | 'map', id: string) => void;
type Tab = 'todo' | 'know' | 'been' | 'pocket';

export class Journal {
  private tab: Tab = 'todo';
  private readonly read: () => JournalData;
  private readonly act: JournalDo;
  private readonly again: () => void;
  constructor(read: () => JournalData, act: JournalDo, again: () => void) { this.read = read; this.act = act; this.again = again; }
  turnTo(tab: Tab): void { this.tab = tab; }

  view(): Node[] {
    const d = this.read(), tab = (id: Tab, n: number) => h('button', { type: 'button', role: 'tab', class: 'tab', 'aria-selected': String(this.tab === id), 'data-k': `tab-${id}`, onclick: () => { this.tab = id; this.again(); } }, W.tabs[id], n ? h('small', {}, String(n)) : null);
    return [
      h('div', { class: 'journal-tabs', role: 'tablist' }, tab('todo', d.open.length), tab('know', d.clues), tab('been', 0), tab('pocket', d.pocket.length)),
      h('div', { class: 'journal', role: 'tabpanel' }, ...this[this.tab](d)),
    ];
  }
  private press(label: string, what: Parameters<JournalDo>[0], id: string, quiet = false): HTMLElement {
    const b = h('button', { type: 'button', class: quiet ? 'quiet' : 'peg', 'data-k': `${what}-${id}`, onclick: () => this.act(what, id) }, h('span', {}, label));
    return quiet ? b : cut(b, 'board', { seed: id.length });
  }
  private todo(d: JournalData): Node[] {
    if (!d.open.length) return [h('p', { class: 'lead' }, W.empty.todo), this.press(W.map, 'map', '')];
    return [h('ul', { class: 'tasks' }, ...d.open.map((q) => cut(h('li', { class: q.aside ? 'aside' : '' },
      h('b', {}, q.name), h('p', {}, q.now), h('small', {}, q.aside ? W.aside : `${q.where} · ${W.step(q.step, q.of)}`),
      h('div', { class: 'choices' }, q.follow ? h('span', { class: 'following' }, W.following) : this.press(q.aside ? W.pickUp : W.follow, 'follow', q.id), this.press(W.drop, 'drop', q.id, true))), 'card', { bite: 9, seed: q.id.length })))];
  }
  private know(d: JournalData): Node[] {
    if (!d.know.length) return [h('p', { class: 'lead' }, W.empty.know)];
    return [h('p', { class: 'dim' }, W.clues(d.clues)), h('ul', { class: 'stitched' }, ...d.know.map((k) => h('li', {}, k)))];
  }
  private been(d: JournalData): Node[] {
    return [this.press(W.map, 'map', ''), ...(d.been.length ? d.been.map((z) => h('section', {}, h('h3', {}, z.name), h('p', { class: 'dim' }, z.line), h('p', { class: 'places' }, ...z.places.map((p) => h('span', { class: p.seen ? 'seen' : '' }, p.seen ? p.name : '?'))))) : [h('p', { class: 'lead' }, W.empty.been)])];
  }
  private pocket(d: JournalData): Node[] {
    if (!d.pocket.length) return [h('p', { class: 'lead' }, W.empty.pocket)];
    return [h('p', { class: 'dim' }, W.pocketHow), h('ul', { class: 'pocket' }, ...d.pocket.map((s) => cut(h('li', {},
      s.picture ? h('img', { src: s.picture, alt: '', width: 72, height: 72 }) : h('i', { class: 'knick' }), h('div', {}, h('b', {}, s.name), h('p', {}, s.line), h('small', {}, `${s.from}. ${W.they(s.saying)}`)),
      h('div', { class: 'choices' }, this.press(s.worn ? W.takeOff : W.wear, s.worn ? 'put' : 'wear', s.id), this.press(s.shown ? W.shown : W.show, 'show', s.id, true))), 'card', { bite: 9, seed: s.id.length * 3 })))];
  }
}
