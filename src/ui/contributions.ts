import type { Made } from '../../shared/contributions.ts';
import { SPOTS } from '../../shared/plan.ts';
import { EACH, NEED, sketchSpot, themeCalled } from '../../shared/together.ts';
import type { UiEvents } from './contract.ts';
import { cut } from './cut.ts';
import { h } from './dom.ts';
import { BUILD, SOURCE, TOGETHER } from './words.ts';

export interface TogetherNow { theme: string; because: string; have: number; makers: number; finished: number }
export interface ContributionsData { entries: Made[]; empty: string[]; together?: TogetherNow | null }

export function buildSheet(data: ContributionsData | undefined, on: UiEvents): Node[] {
  const button = (label: string, go: () => void, key = label) => h('button', { type: 'button', class: 'slip', 'data-k': key, onclick: go }, label);
  const there = (where: string, key: string) => button(BUILD.go, () => on.build('go', where), key);
  const entries = data?.entries ?? [], now = data?.together, theme = themeCalled(now?.theme);
  return [
    ...(now && theme ? [h('div', { class: 'together' }, h('h3', {}, TOGETHER.title), h('p', {}, TOGETHER.now(theme.name)),
      h('div', { class: 'tally', 'aria-hidden': 'true' }, ...Array.from({ length: NEED }, (_, i) => h('i', { class: i < now.have ? 'lit' : '' }))),
      h('p', { class: 'small' }, TOGETHER.count(now.have, NEED, now.makers), now.have >= EACH && now.makers === 1 ? ` ${TOGETHER.lone}` : ''),
      h('p', { class: 'small because' }, `${now.because} ${TOGETHER.next}`),
      now.finished ? h('p', { class: 'small' }, TOGETHER.lanterns(now.finished)) : null,
      !sketchSpot(data?.empty ?? []) ? h('p', {}, TOGETHER.full) :
        cut(button(TOGETHER.make, () => on.build('together'), 'together'), 'card'))] : []),
    ...Object.entries(BUILD.signs).map(([id, label]) => cut(button(label, () => on.build(id), id), 'card')),
    h('a', { class: 'quiet', href: SOURCE, target: '_blank', rel: 'noopener noreferrer' }, BUILD.github),
    h('h3', {}, BUILD.what), entries.length ? h('ul', { class: 'people-list' }, ...entries.map(p => h('li', { class: 'made-row' }, h('span', {}, h('b', {}, p.label || BUILD.log), h('small', {}, BUILD.state[p.state]), p.note ? h('small', {}, p.note) : null), h('div', { class: 'made-do' }, there(p.where, p.id), p.until && p.until > Date.now() ? button(BUILD.undo, () => on.build('undo', p.id), 'undo-' + p.id) : null)))) : h('p', {}, BUILD.none),
    h('h3', {}, BUILD.empty), h('ul', { class: 'people-list' }, ...SPOTS.filter(s => data?.empty.includes(s.id)).map(s => h('li', { class: 'made-row' }, h('span', {}, s.asks), there('spot:' + s.id, s.id)))),
  ];
}
