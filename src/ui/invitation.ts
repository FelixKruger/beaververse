import { cut } from './cut.ts';
import { copy, h } from './dom.ts';
import { qr } from './qr.ts';
import { PEOPLE } from './words.ts';

export function invitation(url: string): Node[] {
  const grid = qr(url);
  const field = h('input', { type: 'url', readonly: true, value: url, 'aria-label': PEOPLE.shareLink });
  const status = h('p', { role: 'status' });
  const copyLink = async () => {
    if (await copy(url)) status.textContent = PEOPLE.linkCopied;
    else { field.focus(); field.select(); }
  };
  const controls: Node[] = [h('button', { type: 'button', class: 'slip', onclick: copyLink }, PEOPLE.copy)];
  if (navigator.share) controls.unshift(cut(h('button', { type: 'button', class: 'peg', onclick: () => { void navigator.share({ title: 'Nearly', url }).catch(() => {}); } }, PEOPLE.share), 'board'));
  const nodes: Node[] = [h('p', { class: 'lead' }, PEOPLE.inviteLead), h('div', { class: 'choices' }, ...controls), field];
  if (grid) {
    const size = grid.length + 8, scale = Math.floor(288 / size);
    const canvas = h('canvas', { width: size * scale, height: size * scale, class: 'meet-qr', role: 'img', 'aria-label': PEOPLE.qr });
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    grid.forEach((row, y) => row.forEach((dark, x) => { if (dark) ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale); }));
    nodes.push(canvas);
  }
  return [...nodes, status];
}
