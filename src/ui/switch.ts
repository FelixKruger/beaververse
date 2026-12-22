// A link can carry a whole beaver. Nobody becomes somebody else without saying so.
import { cut } from './cut.ts';
import { h } from './dom.ts';
import { ME } from './words.ts';

/** `mine` is the name of the beaver who lives here now, empty if they have none, or null if nobody does. */
export function askSwitch(root: HTMLElement, mine: string | null, yes: () => void): void {
  const close = () => el.remove();
  const el = h('div', { class: 'switch', role: 'dialog', 'aria-modal': 'true', 'aria-label': ME.linked },
    cut(h('div', { class: 'note' }, h('p', { class: 'text' }, ME.linked), h('p', { class: 'small' }, ME.linkedMore), mine === null ? null : h('p', { class: 'small' }, ME.linkedMine(mine)),
      h('div', { class: 'choices' },
        cut(h('button', { type: 'button', class: 'slip', onclick: yes }, ME.linkedYes), 'card'),
        cut(h('button', { type: 'button', class: 'peg', onclick: close }, ME.linkedNo), 'board'))), 'paper', { bite: 13 }));
  // Keys pressed here belong to this question and not to the lake behind it.
  el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); });
  root.append(el);
  el.querySelector<HTMLElement>('.peg')?.focus({ preventScroll: true });
}
