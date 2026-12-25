import type { Made } from '../../shared/contributions.ts';
import type { MadeByOthers } from '../game/makers.ts';
import { onRoad, SPOTS } from '../../shared/plan.ts';
import { EACH, NEED, sketchSpot, themeCalled } from '../../shared/together.ts';
import type { UiEvents } from './contract.ts';
import { cut } from './cut.ts';
import { h } from './dom.ts';
import { BUILD, MAKERS, SOURCE, TOGETHER } from './words.ts';

export interface TogetherNow { theme: string; because: string; have: number; makers: number; finished: number }
export interface Island { id: string; name: string; by: string }
export interface ContributionsData { /** You have a home in the valley already. */ home?: boolean; others?: MadeByOthers[]; islands?: Island[]; entries: Made[]; empty: string[]; together?: TogetherNow | null }

export function buildSheet(data: ContributionsData | undefined, on: UiEvents): Node[] {
  const button = (label: string, go: () => void, key = label) => h('button', { type: 'button', class: 'slip', 'data-k': key, onclick: go }, label);
  const there = (where: string, key: string) => button(BUILD.go, () => on.build('go', where), key);
  const entries = data?.entries ?? [], now = data?.together, theme = themeCalled(now?.theme);
  const others = (data?.others ?? []).filter((o) => !o.mine), islands = data?.islands ?? [], row = (name: string, small: string, ...does: Node[]) => h('li', { class: 'made-row' }, h('span', {}, h('b', {}, name), h('small', {}, small)), h('div', { class: 'made-do' }, ...does));
  return [
    h('p', {}, MAKERS.lead),
    ...(data?.home ? [cut(button(BUILD.myHome, () => on.build('home'), 'my-home'), 'card')] : []),
    ...(entries.length ? [
  h('h3', {}, BUILD.what), entries.length ? h('ul', { class: 'people-list' }, ...entries.map(p => h('li', { class: 'made-row' }, h('span', {}, h('b', {}, p.label || BUILD.log), h('small', {}, BUILD.state[p.state]), p.note ? h('small', {}, p.note) : null), h('div', { class: 'made-do' }, there(p.where, p.id), p.until && p.until > Date.now() ? button(BUILD.undo, () => on.build('undo', p.id), 'undo-' + p.id) : null)))) : h('p', {}, BUILD.none),
    h('h3', {}, MAKERS.theirs)] : []),
    ...(others.length && others.every((o) => o.id.startsWith('file-') && /first builders/i.test(o.maker)) ? [h('p', { class: 'small' }, MAKERS.onlyUs)] : []),
    others.length ? h('ul', { class: 'people-list' }, ...others.map((o) => row(o.name, o.alone ? MAKERS.byAnAi(o.maker) : MAKERS.line(o.maker, o.when, o.what), button(MAKERS.goWatch, () => on.build('watch', o.id), 'watch-' + o.id)))) : h('p', { class: 'small' }, MAKERS.nobody),
    ...(islands.length ? [h('h3', {}, MAKERS.islands), h('ul', { class: 'people-list' }, ...islands.map((i) => row(i.name, MAKERS.by(i.by), button(MAKERS.sail, () => on.build('go', 'isle:' + i.id), 'sail-' + i.id))))] : []),
    h('h3', {}, MAKERS.you2), h('p', { class: 'small' }, MAKERS.how),
    ...Object.entries(BUILD.signs).filter(([id]) => id !== 'home' || !data?.home).map(([id, label]) => cut(button(label, () => on.build(id), id), 'card')),
    ...(now && theme ? [h('div', { class: 'together' }, h('h3', {}, TOGETHER.title), h('p', {}, TOGETHER.now(theme.name)),
      h('div', { class: 'tally', 'aria-hidden': 'true' }, ...Array.from({ length: NEED }, (_, i) => h('i', { class: i < now.have ? 'lit' : '' }))),
      h('p', { class: 'small' }, TOGETHER.count(now.have, NEED, now.makers), now.have >= EACH && now.makers === 1 ? ` ${TOGETHER.lone}` : ''),
      h('p', { class: 'small because' }, `${now.because} ${TOGETHER.next}`),
      now.finished ? h('p', { class: 'small' }, TOGETHER.lanterns(now.finished)) : null,
      !sketchSpot(data?.empty ?? []) ? h('p', {}, TOGETHER.full) :
        cut(button(TOGETHER.make, () => on.build('together'), 'together'), 'card'))] : []),
    h('a', { class: 'quiet', href: SOURCE, target: '_blank', rel: 'noopener noreferrer' }, BUILD.github),
    h('h3', {}, BUILD.empty), h('ul', { class: 'people-list' }, ...SPOTS.filter(s => data?.empty.includes(s.id) && (!onRoad(s.id) || s.id === data.empty.find(onRoad))).map(s => h('li', { class: 'made-row' }, h('span', {}, onRoad(s.id) ? MAKERS.freeRow : s.asks), there('spot:' + s.id, s.id)))),
  ];
}
