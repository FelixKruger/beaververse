import type { ChatLine, ChatUpdate } from '../../shared/chat.ts';
import { FOLK_WORDS } from '../../shared/folk-words.ts';
import type { UiEvents } from './contract.ts';
import { h } from './dom.ts';
import { CHAT } from './words.ts';

const key = 'nearly:chat-notice';
let read = false;
try { read = localStorage.getItem(key) === 'yes'; } catch { /* Only this visit. */ }

export function beforeTyping(form: HTMLElement): HTMLElement {
  if (read) return form;
  const notice = h('div', { class: 'chat-first' }, h('p', {}, CHAT.first),
    h('button', { type: 'button', class: 'slip', onclick: () => {
      read = true;
      try { localStorage.setItem(key, 'yes'); } catch { /* Only this visit. */ }
      notice.replaceWith(form);
      form.querySelector<HTMLElement>('input,textarea')?.focus();
    } }, CHAT.agree));
  return notice;
}

export class ChatView {
  readonly latest = h('div', { class: 'chat-latest', hidden: true });
  readonly heard = h('div', { class: 'aloud', 'aria-live': 'polite', 'aria-atomic': 'true' });
  private readonly log = h('div', { class: 'chat-log', role: 'log', 'aria-label': CHAT.title, 'aria-live': 'polite', 'aria-relevant': 'additions' });
  private readonly note = h('p', { class: 'chat-note', role: 'status' });
  private readonly entry = h('div');
  private readonly on: UiEvents;
  private mine = '';
  private open = false;
  private enabled = true;
  private timer = 0;
  live = false;

  constructor(on: UiEvents) { this.on = on; }

  reset(mine: string) {
    this.live = false; this.mine = mine;
    this.log.replaceChildren(); this.entry.replaceChildren();
    this.note.textContent = ''; this.clearLatest();
  }
  private clearLatest() {
    clearTimeout(this.timer);
    this.latest.hidden = true; this.latest.replaceChildren(); this.heard.textContent = '';
  }
  private typing() {
    this.note.textContent = '';
    if (!this.open || !this.enabled) { this.entry.replaceChildren(h('p', {}, this.open ? CHAT.off : CHAT.rest)); return; }
    const field = h('input', { type: 'text', autocomplete: 'off', maxlength: 280, 'aria-label': CHAT.field, placeholder: CHAT.field, enterkeyhint: 'send' });
    const form = h('form', { class: 'chat-form', onsubmit: (e: SubmitEvent) => {
      e.preventDefault();
      if (!field.value.trim()) return;
      this.note.textContent = '';
      this.on.submit('chat', field.value); field.value = ''; field.focus();
    } }, field, h('button', { type: 'submit', class: 'slip' }, CHAT.send));
    this.entry.replaceChildren(beforeTyping(form));
  }
  sheet(friends: boolean, enabled: boolean): Node[] {
    this.enabled = friends || enabled;
    this.typing();
    const audience = h('p', { class: 'dim chat-audience' }, friends ? CHAT.friends : CHAT.public);
    return [audience, this.log, this.entry, this.note];
  }
  focus() {
    this.log.scrollTop = this.log.scrollHeight;
    if (!matchMedia('(pointer: coarse)').matches) this.entry.querySelector('input')?.focus({ preventScroll: true });
  }
  hide(by: string) {
    for (const row of this.log.querySelectorAll<HTMLElement>('.chat-row')) if (row.dataset.by === by) row.remove();
    if (this.latest.dataset.by === by) this.clearLatest();
  }
  update(m: ChatUpdate, showing: boolean) {
    if (m.t === 'chat-start') {
      this.live = true; this.open = m.open; this.log.replaceChildren();
      for (const l of m.lines) this.add(l, true, true);
      this.typing();
    } else if (m.t === 'chat-open') {
      this.open = m.open; this.typing();
    } else if (m.t === 'chat-remove') {
      for (const row of this.log.querySelectorAll<HTMLElement>('.chat-row')) if (m.ids.includes(row.dataset.id!)) row.remove();
      if (m.ids.includes(this.latest.dataset.id!)) this.clearLatest();
    } else {
      const text = m.why === 'care' ? FOLK_WORDS.care : m.why === 'pause' ? CHAT.pause(m.minutes!) : CHAT[m.why];
      if (!showing) return text;
      this.note.textContent = text;
    }
  }
  add(line: ChatLine, showing: boolean, history = false) {
    const own = line.by === this.mine;
    const name = line.name + (own ? ' ' + CHAT.you : '');
    const row = h('div', { class: 'chat-row', 'data-id': line.id, 'data-by': line.by },
      h('p', {}, h('b', { class: own ? 'chat-mine' : '' }, name), ' ', line.text));
    if (!own) {
      const menu = h('details', {}, h('summary', { 'aria-label': CHAT.more + ' ' + name }, '\u2026'),
        h('button', { type: 'button', onclick: () => this.on.meet('hide', line.by) }, CHAT.hide),
        h('button', { type: 'button', onclick: () => this.on.reportLine(line) }, CHAT.report));
      menu.addEventListener('toggle', () => { if (menu.open) menu.scrollIntoView({ block: 'nearest' }); });
      row.append(menu);
    }
    const atEnd = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 12;
    this.log.append(row);
    if (this.log.childElementCount > 30) this.log.firstElementChild!.remove();
    if (own || history || atEnd) this.log.scrollTop = this.log.scrollHeight;
    if (history) return;
    if (own) this.note.textContent = '';
    this.clearLatest();
    if (!showing) this.heard.textContent = name + ' ' + line.text;
    this.latest.dataset.by = line.by; this.latest.dataset.id = line.id;
    if (!showing) {
      this.latest.replaceChildren(h('b', {}, name), ' ', line.text);
      this.latest.hidden = false;
    }
    this.timer = window.setTimeout(() => this.clearLatest(), 5500);
  }
}
