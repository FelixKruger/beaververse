// The little that /bring does by itself: this town's own address in every line, copying, and opening the AI somebody was sent to.
import { filled } from '../../shared/ais.ts';
import { BRING } from '../ui/agent-words.ts';
import { copy } from '../ui/dom.ts';
import { configuredTown, serverOrigin } from '../net/town.ts';

const town = serverOrigin(location.origin + location.pathname, configuredTown()) ?? location.origin, all = <T extends HTMLElement>(what: string) => document.querySelectorAll<T>(what);
for (const el of all('[data-fill]')) el.textContent = filled(el.dataset.fill!, town);
for (const el of all<HTMLAnchorElement>('[data-to]')) el.href = filled(el.dataset.to!, town);
for (const b of all('[data-copy]')) b.addEventListener('click', async () => {
  const label = b.textContent!;
  if (!(await copy(filled(b.dataset.copy!, town)))) return;
  b.textContent = BRING.copied;
  setTimeout(() => { b.textContent = label; }, 2000);
});
const show = () => { const el = document.getElementById(location.hash.slice(1)); if (el instanceof HTMLDetailsElement) { el.open = true; el.scrollIntoView({ block: 'start' }); } };
addEventListener('hashchange', show);
show();
