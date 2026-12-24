import type { Coat } from '../../shared/protocol.ts';
import { FURS } from '../play/beaver.ts';
import { beforeTyping } from './chat.ts';
import { h } from './dom.ts';
import { cut } from './cut.ts';
import type { UiEvents } from './contract.ts';
import { bellCalendar, bellAt } from '../../shared/bell.ts';
import { PEOPLE } from './words.ts';
import { VALLEY_WORDS } from '../game/valley-words.ts';

export interface PeopleData {
  count: number | null;
  left: number | null;
  watching: boolean;
  bell?: number;
  paired?: string | null;
  rows: { id: string; name: string; coat: Coat; where: string }[];
}

function portrait(coat: Coat): HTMLElement {
  const canvas = h('canvas', { width: 80, height: 80, class: 'people-portrait', 'aria-hidden': 'true' });
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const fur = FURS[coat.fur % FURS.length] ?? FURS[0]!;
  const oval = (x: number, y: number, w: number, height: number, colour: number | string) => {
    ctx.fillStyle = typeof colour === 'number' ? '#' + colour.toString(16).padStart(6, '0') : colour;
    ctx.beginPath(); ctx.ellipse(x, y, w, height, 0, 0, 2 * Math.PI); ctx.fill();
  };
  oval(23, 25, 9, 10, fur.dark); oval(57, 25, 9, 10, fur.dark);
  oval(40, 58, 25, 10, coat.scarf); oval(56, 65, 8, 8, coat.scarf);
  oval(40, 38, 24, 20, fur.coat); oval(40, 47, 15, 10, fur.belly);
  oval(30, 35, 3, 3, '#261b17'); oval(50, 35, 3, 3, '#261b17');
  oval(40, 42, 5, 3, '#261b17');
  ctx.fillStyle = '#fff4d8'; ctx.fillRect(36, 48, 3, 6); ctx.fillRect(41, 48, 3, 6);
  return canvas;
}

function chat(id: string, on: UiEvents): HTMLElement {
  const field = h('textarea', { maxlength: 140, rows: 2, 'aria-label': PEOPLE.privateLine, placeholder: PEOPLE.privateLine });
  return beforeTyping(h('form', { class: 'meet-chat', onsubmit: (e: SubmitEvent) => { e.preventDefault(); if (field.value.trim()) { on.meet('whisper', id, field.value); field.value = ''; } } }, field, h('button', { class: 'slip', type: 'submit' }, PEOPLE.send)));
}

/** Whose "More" is open. The sheet is drawn again whenever somebody walks, and must not snap shut under a thumb. */
const unfolded = new Set<string>();

export function peopleSheet(data: PeopleData, on: UiEvents): Node[] {
  const button = (label: string, action: () => void, key = label) =>
    h('button', { type: 'button', class: 'slip', 'data-k': key, onclick: action }, label);
  const chip = (label: string, action: () => void, key: string, who: string) => { const b = cut(button(label, action, key), 'card', { bite: 6 }); b.setAttribute('aria-label', `${label}: ${who}`); return b; };
  const rows = [...data.rows].sort((a, b) => Number(b.id === data.paired) - Number(a.id === data.paired) || a.name.localeCompare(b.name)).map((p) => {
    const paired = data.paired === p.id;
    const more = h('details', { class: 'people-more', open: unfolded.has(p.id) }, h('summary', { 'data-k': 'more-' + p.id, 'aria-label': `${PEOPLE.more}: ${p.name}` }, PEOPLE.more),
      paired ? null : button(PEOPLE.paw, () => on.meet('paw', p.id), 'paw-' + p.id), button(PEOPLE.hide, () => on.meet('hide', p.id), 'hide-' + p.id), button(PEOPLE.report, () => on.meet('report', p.id), 'report-' + p.id));
    more.addEventListener('toggle', () => { if (more.open) unfolded.add(p.id); else unfolded.delete(p.id); });
    return h('li', {}, portrait(p.coat), h('span', { class: 'who' }, h('b', {}, p.name), h('small', {}, p.where)),
      h('div', { class: 'people-first' }, chip(PEOPLE.goShort, () => on.meet('go', p.id), 'go-' + p.id, p.name), chip(PEOPLE.wave, () => on.meet('wave', p.id), 'wave-' + p.id, p.name)),
      paired ? h('div', { class: 'people-talk' }, chat(p.id, on), button(PEOPLE.release, () => on.meet('release', p.id), 'release-' + p.id)) : null, more);
  });
  const nodes: Node[] = [cut(h('button', { type: 'button', class: 'peg', 'data-k': 'invite', onclick: () => on.meet('invite') }, PEOPLE.invite), 'board'), cut(h('button', { type: 'button', class: 'peg', 'data-k': 'come', onclick: () => on.meet('come') }, VALLEY_WORDS.come), 'board')];
  if (data.count === null) nodes.push(h('p', {}, PEOPLE.looking));
  else if (data.count === 1) nodes.push(h('p', { class: 'lead' }, PEOPLE.quiet),
    ...(data.left === null ? [] : [h('p', { class: 'dim' }, PEOPLE.left(data.left))]),
    button(data.watching ? PEOPLE.watching : PEOPLE.watch, () => on.meet('watch'), 'watch'));
  if (rows.length) nodes.push(h('ul', { class: 'people-list' }, ...rows));
  if (data.bell !== undefined) nodes.push(bellNote(data.bell));
  return nodes;
}

/** The sign by the bell asks for these many times a second, and a clock face is expensive to make. */
let told = { next: 0, words: '' };
export const bellWords = (now: number): string => {
  const bell = bellAt(now);
  if (bell.active) return PEOPLE.bellActive;
  if (told.next !== bell.next) told = { next: bell.next, words: PEOPLE.bellNext(new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(bell.next)) };
  return told.words;
};


function bellNote(now: number): HTMLElement {
  const add = () => {
    const url = URL.createObjectURL(new Blob([bellCalendar(bellAt(now).next)], { type: 'text/calendar' }));
    const a = h('a', { href: url, download: 'dusk-bell.ics' }); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return h('section', { class: 'bell-note' }, h('h3', {}, PEOPLE.bell), h('p', {}, bellWords(now)), h('button', { type: 'button', class: 'slip', onclick: add }, PEOPLE.calendar));
}
