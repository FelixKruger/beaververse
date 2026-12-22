import type { Made } from '../../shared/contributions.ts';
import { SPOTS } from '../../shared/plan.ts';
import type { UiEvents } from './contract.ts';
import { cut } from './cut.ts';
import { h } from './dom.ts';
import { BUILD, SOURCE } from './words.ts';

export interface ContributionsData { entries: Made[]; empty: string[] }

export function buildSheet(data: ContributionsData | undefined, on: UiEvents): Node[] {
  const button = (label: string, go: () => void, key = label) => h('button', { type: 'button', class: 'slip', 'data-k': key, onclick: go }, label);
  const there = (where: string, key: string) => button(BUILD.go, () => on.build('go', where), key);
  const entries = data?.entries ?? [];
  return [
    ...Object.entries(BUILD.signs).map(([id, label]) => cut(button(label, () => on.build(id), id), 'card')),
    h('a', { class: 'quiet', href: SOURCE, target: '_blank', rel: 'noopener noreferrer' }, BUILD.github),
    h('h3', {}, BUILD.what), entries.length ? h('ul', { class: 'people-list' }, ...entries.map(p => h('li', { class: 'made-row' }, h('span', {}, h('b', {}, p.label || BUILD.log), h('small', {}, BUILD.state[p.state]), p.note ? h('small', {}, p.note) : null), h('div', { class: 'made-do' }, there(p.where, p.id), p.until && p.until > Date.now() ? button(BUILD.undo, () => on.build('undo', p.id), 'undo-' + p.id) : null)))) : h('p', {}, BUILD.none),
    h('h3', {}, BUILD.empty), h('ul', { class: 'people-list' }, ...SPOTS.filter(s => data?.empty.includes(s.id)).map(s => h('li', { class: 'made-row' }, h('span', {}, s.asks), there('spot:' + s.id, s.id)))),
  ];
}
