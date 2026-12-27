// The line you type into. It finishes your sentence in grey, the way a code editor does, and never insists.
import type { Compose, ComposeKind, UiEvents } from './contract.ts';
import { cut } from './cut.ts';
import { h } from './dom.ts';
import { icon } from './icons.ts';
import { COMPOSE, FIELD } from './words.ts';

export interface FieldLook { label: string; ghosts: readonly string[]; more?: Compose['more']; max?: number; submit(text: string): void }

export class Field {
  readonly el: HTMLElement;
  readonly box: HTMLTextAreaElement;
  /** What was last sent, so a button to send it again can wait until something changes. */
  sent = '';
  private readonly typed = h('span', { class: 'typed' });
  private readonly grey = h('span', { class: 'greyed' });
  private readonly aloud = h('span', { class: 'aloud' });
  private look: FieldLook;
  private n = 0;
  /** The last grey words taken whole. Asking for another idea may replace those, never something typed. */
  private taken = '';
  private timer = 0;

  constructor(look: FieldLook) {
    this.look = look;
    const id = `grey-${Math.random().toString(36).slice(2, 8)}`;
    this.aloud.id = id;
    this.box = h('textarea', { rows: 1, maxlength: look.max ?? 160, 'aria-label': look.label, 'aria-describedby': id, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', spellcheck: false });
    this.el = h('div', { class: 'field' }, this.box, h('div', { class: 'mirror', 'aria-hidden': 'true' }, this.typed, this.grey, '\u200b'), this.aloud);
    cut(this.el, 'hollow', { bite: 7, seed: 9 });
    this.box.addEventListener('input', () => this.draw());
    this.box.addEventListener('focus', () => this.el.classList.add('live'));
    // Leave the grey tappable for a moment, or the tap that takes it would first put it out of reach.
    this.box.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== this.box) this.el.classList.remove('live'); }, 250));
    this.grey.addEventListener('pointerdown', (e) => { e.preventDefault(); this.take(); });
    this.box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') e.stopPropagation();
      if (e.isComposing) return;
      const end = this.box.selectionStart === this.box.value.length && this.box.selectionEnd === this.box.value.length;
      if (e.key === 'Tab' && !e.shiftKey && this.hint) { e.preventDefault(); this.take(); }
      else if (e.key === 'ArrowRight' && end && this.hint) { e.preventDefault(); this.take(); }
      else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.go(); }
    });
    this.draw();
    this.timer = window.setInterval(() => { if (!this.box.isConnected) { clearInterval(this.timer); return; } if (!this.box.value && this.look.ghosts.length > 1) this.shuffle(); }, 4600);
  }

  get value(): string { return this.box.value.trim(); }
  set value(text: string) { this.box.value = text; this.draw(); }
  get hint(): string { return this.grey.textContent ?? ''; }

  set(look: FieldLook): void { this.look = look; this.box.setAttribute('aria-label', look.label); this.draw(); }

  /** What would finish the words so far. */
  private rest(text: string): string {
    const { ghosts, more } = this.look;
    if (!text) return ghosts.length ? ghosts[this.n % ghosts.length]! : '';
    const said = more?.(text) ?? ghosts.find((g) => g.length > text.length && g.toLowerCase().startsWith(text.toLowerCase())) ?? '';
    return said.toLowerCase().startsWith(text.toLowerCase()) ? said.slice(text.length) : said;
  }

  private draw(): void {
    const text = this.box.value, rest = this.rest(text);
    this.typed.textContent = text;
    this.el.classList.toggle('own', !!text && text !== this.taken);
    this.el.classList.toggle('hinting', !!rest);
    this.el.classList.toggle('same', !!text && text.trim() === this.sent);
    if (rest !== this.grey.textContent) {
      this.grey.textContent = rest;
      this.aloud.textContent = rest ? FIELD.grey(rest.trim()) : '';
      if (!text) { this.grey.classList.remove('in'); void this.grey.offsetWidth; this.grey.classList.add('in'); }
    }
  }

  shuffle(): void { if (this.box.value && this.box.value === this.taken) this.box.value = ''; this.n++; if (!this.box.value) this.draw(); }
  take(): void {
    const whole = !this.box.value;
    this.box.value = (this.box.value + this.hint).slice(0, this.box.maxLength);
    if (whole) this.taken = this.box.value;
    this.draw();
    this.box.focus();
    this.box.setSelectionRange(this.box.value.length, this.box.value.length);
  }
  /** Enter on an empty line takes the grey words first, so you see what you are about to send. */
  go(): void { if (this.value) { this.sent = this.value; this.look.submit(this.value); this.draw(); } else if (this.hint) this.take(); }
}

export class Composer {
  readonly el = h('section', { class: 'compose late', role: 'dialog' });
  private readonly on: UiEvents;
  private readonly title = h('h2');
  private readonly note = h('p', { class: 'honest', role: 'status' });
  private readonly choices = h('div', { class: 'choices' });
  private readonly dyes = h('div', { class: 'dyes', role: 'group' });
  private readonly share = h('input', { type: 'checkbox' });
  private readonly sharing = h('label', { class: 'wish-share' }, this.share, h('span'));
  private go = h('span');
  private readonly shuffle: HTMLButtonElement;
  private field: Field;
  kind: ComposeKind | null = null;

  constructor(on: UiEvents) {
    this.on = on;
    this.field = new Field({ label: '', ghosts: [], submit: () => {} });
    this.shuffle = h('button', { type: 'button', class: 'quiet shuffle', onclick: () => this.field.shuffle() }, icon('shuffle', 20), h('span', {}, FIELD.shuffle));
    const close = h('button', { type: 'button', class: 'round', 'aria-label': FIELD.close, onclick: () => this.close() }, icon('close', 18));
    this.el.append(h('div', { class: 'in' }, h('header', {}, this.title, close), this.field.el, this.note, this.sharing, this.dyes, this.choices, h('footer', {}, this.shuffle, h('p', { class: 'keys tip' }, h('kbd', {}, 'Tab'), ` ${FIELD.tab}`), h('p', { class: 'taps tip' }, FIELD.tapGrey), this.go)));
    cut(this.el, 'sheet', { bite: 17, seed: 88 });
    this.el.hidden = true;
  }

  show(c: Compose | null): void {
    if (!c) { this.kind = null; this.field.box.blur(); this.el.hidden = true; return; }
    const w = COMPOSE[c.kind], same = this.kind === c.kind, look: FieldLook = { label: c.title || w.label, ghosts: c.ghosts, ...(c.more ? { more: c.more } : {}), submit: (text) => this.submit(text) };
    this.kind = c.kind;
    if (same) this.field.set(look);
    else { const next = new Field(look); this.field.el.replaceWith(next.el); this.field = next; }
    if (c.draft) this.field.value = c.draft;
    this.title.textContent = c.title || w.label;
    this.el.setAttribute('aria-label', this.title.textContent);
    this.note.textContent = c.note ?? '';
    this.note.hidden = !c.note;
    this.el.classList.toggle('plain', !!c.plain);
    this.sharing.hidden = !c.shareWish;
    this.sharing.querySelector('span')!.textContent = c.shareWish ?? '';
    if (!same || !c.shareWish) this.share.checked = false;
    const choices = c.choices ?? [];
    // Small changes go last and stay small, so the sketch itself is not buried.
    this.choices.replaceChildren(...[...choices.filter((o) => !o.quiet), ...choices.filter((o) => o.quiet)].map((o, i) => { const b = h('button', { type: 'button', class: o.quiet ? 'quiet' : i ? 'slip' : 'peg', onclick: () => this.on.composeChoice(c.kind, o.id) }, h('span', {}, o.label)); return o.quiet ? b : cut(b, i ? 'card' : 'board', { seed: 30 + i }); }));
    this.choices.hidden = !choices.length;
    this.dyes.hidden = !c.swatches?.length;
    this.dyes.replaceChildren(...(c.swatches ?? []).map((hue) => h('button', { type: 'button', class: 'dye', style: `background:${hue}`, 'aria-label': `${FIELD.colour} ${hue}`, onclick: () => this.on.composeChoice(c.kind, `c:${hue}`) })));
    // Once there is a sketch to say yes to, that is the button that matters.
    const second = choices.length > 0, go = cut(h('button', { type: 'button', class: second ? 'slip' : 'peg', onclick: () => this.field.go() }, h('span', {}, second ? w.again : w.go)), second ? 'card' : 'board', { seed: 3 });
    this.go.replaceWith(go);
    this.go = go;
    this.shuffle.hidden = c.ghosts.length < 2;
    this.el.classList.toggle('noted', !!c.note || choices.length > 0);
    this.el.hidden = false;
    if (c.plain) this.choices.querySelector<HTMLElement>('.peg')?.focus({ preventScroll: true });
    else if (!same) this.field.box.focus({ preventScroll: true });
  }

  private submit(text: string): void {
    const kind = this.kind;
    if (!kind) return;
    if (kind === 'chat' || kind === 'tell') this.field.value = '';
    // Fold the phone's keyboard away, so what was asked for can be seen.
    else if (matchMedia('(pointer: coarse)').matches) this.field.box.blur();
    this.on.submit(kind, text, !this.sharing.hidden && this.share.checked);
  }

  close(): void {
    const kind = this.kind;
    this.show(null);
    if (kind) this.on.composeClose(kind);
  }
}

/** How much of the bottom of the page a phone's keyboard is covering. */
export function followKeyboard(root: HTMLElement): void {
  const v = window.visualViewport;
  if (!v) return;
  const set = () => { const kb = Math.max(0, innerHeight - v.height - v.offsetTop); root.style.setProperty('--kb', `${kb > 80 ? kb : 0}px`); root.classList.toggle('typing', kb > 80); };
  v.addEventListener('resize', set);
  v.addEventListener('scroll', set);
  requestAnimationFrame(set);
}
