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

/** Something the player has to know before going on. It stays until they press the button. */
export function tellStay(root: HTMLElement, text: string, label: string, act: () => void = () => undefined): void {
  root.querySelector('.stay')?.remove();
  const el = h('div', { class: 'switch stay', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': text },
    cut(h('div', { class: 'note' }, h('p', { class: 'text' }, text), h('div', { class: 'choices' }, cut(h('button', { type: 'button', class: 'slip', onclick: () => { el.remove(); act(); } }, label), 'card'))), 'paper', { bite: 13 }));
  el.addEventListener('keydown', (e) => e.stopPropagation());
  root.append(el);
  el.querySelector<HTMLElement>('.slip')?.focus({ preventScroll: true });
}
