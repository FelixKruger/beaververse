// "Bring your AI": one screen that always shows the one next thing to do. Which one do you talk to, three steps at most, who is at the door, and
// then what to say to it. What each AI wants lives in shared/ais.ts, every word in agent-words.ts.
import { AIS, aiCalled, filled, hueFor, mcpOf, reachable } from '../../shared/ais.ts';
import type { Ai, AiStep, Picture } from '../../shared/ais.ts';
import { recipe, recipeFix } from '../../shared/recipe.ts';
import { pictureMarkup } from './agent-pictures.ts';
import { BRING, DOOR, RECIPE } from './agent-words.ts';
import { Field } from './compose.ts';
import type { AgentCard, PanelData, UiEvents } from './contract.ts';
import { cut } from './cut.ts';
import type { Stock } from './cut.ts';
import { copy, h } from './dom.ts';
import { icon } from './icons.ts';
import { time } from './words.ts';
import type { IconName } from './icons.ts';
import { agentManagement } from './notebook.ts';

type Page = 'start' | 'code' | 'none' | 'other' | 'borrow' | { ai: string };
/** Nothing came for this long. Then it says what usually went wrong. */
const SLOW = 120_000, KEPT = 'nearly.ai';
const words = (text: string, cls = '') => h('p', { class: cls }, text);
const press = (label: string, fn: () => void, stock: Stock = 'board', more: { icon?: IconName; key?: string; cls?: string } = {}) =>
  cut(h('button', { type: 'button', class: `${stock === 'board' ? 'peg' : 'slip'} ${more.cls ?? ''}`, 'data-k': more.key ?? label, onclick: fn }, more.icon ? icon(more.icon, 22) : null, h('span', {}, label)), stock);
const quiet = (label: string, fn: () => void, key = label) => h('button', { type: 'button', class: 'quiet', 'data-k': key, onclick: fn }, label);
const kept = (): string | null => { try { return localStorage.getItem(KEPT); } catch { return null; } };
const keep = (id: string | null): void => { try { if (id) localStorage.setItem(KEPT, id); else localStorage.removeItem(KEPT); } catch { /* a private window forgets */ } };
/** The server counts what is left in seconds. */
export function leftWords(seconds: number | undefined): string | null {
  if (seconds === undefined) return null;
  const m = Math.floor(seconds / 60);
  return m < 1 ? time.soon : m < 60 ? time.minutes(m) : time.hours(Math.floor(m / 60), m % 60);
}
/** A phone or a tablet: the AI's own app would lie on top of this page, and there is no terminal. */
export const onPhone = (): boolean => { const n = navigator as Navigator & { userAgentData?: { mobile?: boolean } }; return !!n.userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile/i.test(n.userAgent) || (/Mac/.test(n.userAgent) && n.maxTouchPoints > 1) || matchMedia('(pointer: coarse) and (hover: none) and (max-width: 700px)').matches; };
/** A light in its own colour, wings open. */
const mark = (hue: number, size = 34): HTMLElement => { const s = h('span', { class: 'glint', style: `--hue:${hue}` }, icon('light', size)); return s; };
function picture(what: Picture, name: string): Node { const holder = document.createElement('div'); holder.innerHTML = pictureMarkup(what, name); return holder.firstElementChild!; }

export class AgentPanel {
  private page: Page = 'start';
  private data!: PanelData;
  private readonly on: UiEvents;
  private readonly redraw: () => void;
  /** Which first request was tapped, and what it did. */
  private tapped: { n: number; said: boolean } | null = null;
  private asked = { at: 0, times: 0 };
  private since = 0;
  private timer = 0;
  private another = false;
  private hat = false;
  private wish = '';
  private note = '';
  private trouble: { say: string; fix: string } | null = null;

  constructor(on: UiEvents, redraw: () => void) {
    this.on = on; this.redraw = redraw;
    const was = aiCalled(kept());
    // They went to the other app and came back, maybe to a page that had to load again. Then this is where they were.
    if (was) this.page = { ai: was.id };
  }

  /** Anything of its own that changes what is on the paper. */
  get state(): unknown { return [this.page, this.tapped, this.another, this.hat, this.note, this.trouble, this.since > 0 && Date.now() - this.since > SLOW]; }
  title(a: AgentCard): string { return a.door?.match ? BRING.knock(a.door.name) : this.settled(a) ? BRING.peg.here(a.name ?? '') : this.page === 'borrow' ? RECIPE.title : BRING.title; }
  private settled(a: AgentCard): boolean { return (a.state === 'here' || a.state === 'quiet') && !this.another; }

  /** Where the arrow at the top leads, or null when there is nothing behind this. */
  private get behind(): Page | null { const { page } = this; return page === 'start' ? null : page === 'code' || page === 'none' ? 'start' : page === 'other' ? 'code' : page === 'borrow' ? 'none' : aiCalled(page.ai)?.kind === 'code' ? 'code' : 'start'; }
  canGoBack(a: AgentCard): boolean { return !a.door && !this.settled(a) && this.behind !== null; }
  goBack(): void { if (this.behind) this.go(this.behind); }
  /** Leave the paper as somebody would like to find it next time. */
  closed(): void { clearTimeout(this.timer); this.since = 0; this.tapped = null; this.another = false; this.trouble = null; if (this.page === 'code' || this.page === 'none' || this.page === 'other') this.page = 'start'; }
  /** Straight to the copy-and-paste way, for example with a change that has just been copied. */
  borrow(note = ''): void { this.page = 'borrow'; this.note = note; this.trouble = null; }
  arrived(): void { keep(null); this.page = 'start'; this.another = false; this.tapped = null; this.since = 0; }

  private go(page: Page): void {
    this.page = page; this.note = ''; this.trouble = null; this.since = 0; this.asked = { at: 0, times: 0 };
    keep(typeof page === 'object' ? page.ai : null);
    this.redraw();
  }

  view(data: PanelData): (Node | null)[] {
    this.data = data;
    const { agent: a } = data;
    if (a.door?.match) return this.knock(a.door.name, a.door.match);
    if (a.door) return [h('div', { class: 'coming' }, mark(hueFor(a.door.name), 64)), words(BRING.coming(a.door.name), 'lead middle')];
    if (this.settled(a)) return this.here(a);
    if (typeof this.page === 'object') { const ai = aiCalled(this.page.ai); if (ai) return this.steps(ai, a); this.page = 'start'; }
    if (this.page === 'code') return this.codes();
    if (this.page === 'none') return this.nobody();
    if (this.page === 'other') return this.other(a);
    if (this.page === 'borrow') return this.recipe(a);
    return this.start(a);
  }

  // ---------------------------------------------------------------- which one

  private tile(label: string, more: string, hue: number, fn: () => void, dim: string | null, key = label, art?: IconName): HTMLElement {
    return cut(h('button', { type: 'button', class: `tile${dim ? ' faint' : ''}`, 'data-k': key, onclick: fn }, art ? icon(art, 34) : mark(hue), h('b', {}, label), dim ?? more ? h('small', {}, dim ?? more) : null), dim ? 'hollow' : 'card', { bite: 9 });
  }
  /** Why it does not work from here, in a few words, or null. */
  private dim(ai: Ai): string | null { return ai.kind === 'chat' && !reachable(this.data.agent.address) ? BRING.farShort : onPhone() && ai.phone === 'no' ? ai.phoneSays ?? null : null; }
  private start(a: AgentCard): (Node | null)[] {
    const chats = AIS.filter((q) => q.kind === 'chat');
    return [
      words(BRING.lead, 'lead'), words(BRING.promise, 'dim'),
      h('h3', { class: 'ask-which' }, BRING.which),
      h('div', { class: 'tiles' }, ...chats.map((q) => this.tile(q.name, '', hueFor(q.name), () => this.go({ ai: q.id }), this.dim(q))),
        this.tile(BRING.code, BRING.codeMore, hueFor('Claude Code'), () => this.go('code'), onPhone() ? AIS.find((q) => q.kind === 'code')!.phoneSays! : null, 'code', 'cog'),
        this.tile(BRING.none, BRING.noneMore, 0, () => this.go('none'), null, 'none', 'paw')),
      a.address && !reachable(a.address) ? words(BRING.far, 'dim small') : null,
      this.about(), agentManagement(),
    ];
  }
  private about(): HTMLElement { return h('p', { class: 'small' }, h('a', { href: BRING.moreUrl, target: '_blank', rel: 'noopener' }, BRING.more)); }
  private codes(): (Node | null)[] {
    return [h('div', { class: 'tiles' }, ...AIS.filter((q) => q.kind === 'code').map((q) => this.tile(q.name, '', hueFor(q.name), () => this.go({ ai: q.id }), this.dim(q))), this.tile(BRING.other, BRING.otherMore, 200, () => this.go('other'), null, 'other', 'speech'))];
  }

  // ---------------------------------------------------------------- one of them

  private steps(ai: Ai, a: AgentCard): (Node | null)[] {
    const far = onPhone() && ai.phone === 'no', cut_ = ai.kind === 'chat' && !reachable(a.address);
    this.waitFor();
    if (a.alone || cut_) return [this.head(ai), words(BRING.far, 'lead'), this.instead()];
    const steps = far
      ? [words(ai.kind === 'code' ? BRING.codesOnComputer(ai.name) : BRING.needsComputer(ai.name), 'lead'), this.sender(ai), this.letters(a, BRING.lettersFar)]
      : [h('ol', { class: 'steps' }, ...ai.steps.map((s) => this.step(s, a.address, ai.name))), this.letters(a, BRING.letters)];
    return [this.head(ai), ...steps, this.waiting(ai), far ? this.instead() : ai.sure ? null : this.instead()];
  }
  private head(ai: Ai): HTMLElement { return h('div', { class: 'ai-head' }, mark(hueFor(ai.name), 40), h('div', {}, h('h3', {}, ai.name), h('small', {}, ai.needs, onPhone() && ai.phone === 'try' && ai.phoneSays ? ` ${ai.phoneSays}` : ''))); }
  private step(s: AiStep, town: string, name: string): HTMLElement {
    const pictures = s.see?.length ? h('div', { class: 'pictures' }, ...s.see.map((q) => picture(q, name))) : null;
    const text = s.copy ? filled(s.copy, town) : null;
    const act = text !== null ? this.copier(s.button ?? BRING.copied, text) : s.to ? this.opener(s.button!, filled(s.to, town)) : null;
    // A step that happens elsewhere needs no room of its own: its picture stands beside the words.
    return h('li', { class: act ? '' : 'aside' }, h('div', {}, words(s.say), text !== null ? h('pre', {}, text) : null, pictures, act));
  }
  private opener(label: string, to: string, key = label): HTMLElement { return cut(h('a', { class: 'peg big', href: to, 'data-k': key, ...(/^https?:/.test(to) ? { target: '_blank', rel: 'noopener' } : {}) }, h('span', {}, label), icon('go', 18)), 'board'); }
  private copier(label: string, text: string, then?: () => void): HTMLElement {
    const by = h('p', { class: 'byhand', hidden: true }), b = press(label, async () => {
      const span = b.querySelector('span')!;
      if (await copy(text)) { span.textContent = BRING.copied; b.classList.add('done'); setTimeout(() => { span.textContent = label; b.classList.remove('done'); }, 2200); then?.(); } else { by.replaceChildren(h('code', {}, text)); by.hidden = false; }
    }, 'board', { cls: 'big', key: label });
    b.setAttribute('aria-live', 'polite');
    return h('div', { class: 'copier' }, b, by);
  }
  private sender(ai: Ai): HTMLElement {
    const url = new URL(`${BRING.moreUrl}#${ai.id}`, location.origin + location.pathname).href;
    const b = press(BRING.send, async () => {
      if (navigator.share) { await navigator.share({ title: BRING.sendText(ai.name), url }).catch(() => undefined); return; }
      if (await copy(url)) b.querySelector('span')!.textContent = BRING.sent;
    }, 'board', { cls: 'big' });
    return b;
  }
  private instead(): HTMLElement { return quiet(BRING.instead, () => this.go('borrow')); }
  /** Six letters, large. They are only good for one knock. */
  private letters(a: AgentCard, say: string): HTMLElement {
    const code = a.code ?? '      ';
    return cut(h('div', { class: `pass${a.code ? '' : ' soon'}` }, h('p', {}, say), h('div', { class: 'letters', role: 'img', 'aria-label': `${BRING.lettersLabel}: ${[...code].join(' ')}` }, ...[...code].map((c) => h('span', {}, c)))), 'cloth', { stitch: true, bite: 12 });
  }
  /** While this page is open there are always letters that work. */
  private waitFor(): void {
    const { agent: a } = this.data, now = Date.now();
    this.since ||= now;
    clearTimeout(this.timer);
    if (!a.alone && !a.code && now - this.asked.at > 3000 && this.asked.times < 12 && !document.hidden) { this.asked = { at: now, times: this.asked.times + 1 }; setTimeout(() => this.on.agent('invite'), 0); }
    this.timer = window.setTimeout(() => this.redraw(), Math.max(4000, SLOW + 200 - (now - this.since)));
  }
  private waiting(ai: Ai | null): HTMLElement {
    const slow = Date.now() - this.since > SLOW, name = ai?.name ?? null;
    return h('div', { class: 'waiting', role: 'status' }, h('i', { class: 'lantern' }), h('div', {}, h('b', {}, BRING.waiting(name)), slow && ai ? h('small', {}, `${BRING.slow} ${ai.stuck}`) : h('small', {}, onPhone() && ai ? BRING.nap : BRING.waitingMore)));
  }

  private other(a: AgentCard): (Node | null)[] {
    this.waitFor();
    if (a.alone) return [words(BRING.far, 'lead'), this.instead()];
    return [
      h('ol', { class: 'steps or' }, h('li', {}, h('div', {}, words(BRING.otherAddress), h('pre', {}, mcpOf(a.address)), this.copier(BRING.copyAddress, mcpOf(a.address)))), h('li', {}, h('div', {}, words(BRING.otherInvite), a.invitation ? this.copier(BRING.copyInvite, a.invitation) : null))),
      this.letters(a, BRING.letters), this.waiting(null),
    ];
  }

  // ---------------------------------------------------------------- at the door, and in

  private knock(name: string, match: string): Node[] {
    return [
      h('div', { class: 'coming' }, mark(hueFor(name), 64)), words(BRING.match, 'lead middle'), cut(h('div', { class: 'pair' }, h('span', {}, match)), 'cloth', { stitch: true, bite: 12 }),
      h('div', { class: 'choices yesno' }, press(DOOR.yes, () => this.on.agent('mine'), 'board', { cls: 'big' }), press(DOOR.no, () => this.on.agent('not-mine'), 'card', { cls: 'big' })), words(BRING.careful, 'dim small'),
    ];
  }
  private here(a: AgentCard): (Node | null)[] {
    const ai = aiCalled(a.ai), direct = !!a.listens, n = a.waiting ?? 0;
    const tap = (text: string, i: number) => async () => {
      if (direct) this.on.agent('say', text); else if (!(await copy(text))) return;
      this.tapped = { n: i, said: direct }; this.redraw();
    };
    const talk = ai?.app && this.tapped && !this.tapped.said ? this.opener(BRING.open(ai.name), ai.app, 'app') : null;
    return [
      n ? cut(h('div', { class: 'ideas' }, h('b', {}, BRING.ideas(n)), press(BRING.see, () => this.on.agent('see'), 'board', { key: 'see' })), 'card', { bite: 10 }) : null,
      h('h3', { class: 'now' }, BRING.now), words(direct ? BRING.tapSay : `${ai ? `${ai.talk} ` : ''}${BRING.tapCopy}`, 'dim'),
      h('div', { class: 'first' }, ...a.first.map((t, i) => cut(h('button', { type: 'button', class: `request${this.tapped?.n === i ? ' done' : ''}`, 'data-k': `first-${i}`, onclick: tap(t, i) }, h('span', {}, `“${t}”`), icon(this.tapped?.n === i ? 'check' : direct ? 'speech' : 'copy', 20)), 'card', { bite: 9 }))),
      this.tapped ? words(this.tapped.said ? BRING.saidIt : BRING.pasteIn(ai?.name ?? 'its window'), 'done-line') : words(BRING.own, 'dim small'), talk,
      direct ? press(BRING.talk, () => this.on.agent('talk'), 'board', { icon: 'speech', key: 'talk' }) : null,
      h('section', {}, words(BRING.can, 'dim small'),
        a.remembered ? words(BRING.remembered, 'dim small') : h('div', { class: 'choices' }, a.left !== undefined ? words(BRING.left(leftWords(a.left)!), 'dim small') : null, press(BRING.remember, () => this.on.agent('remember'), 'card')),
        a.friends ? this.meet(a.meet) : null,
        h('div', { class: 'choices' }, press(BRING.home, () => this.on.agent('home'), 'card'), quiet(BRING.another, () => { this.another = true; this.go('start'); }))),
      agentManagement(a.name),
    ];
  }
  private meet(on: boolean): HTMLElement {
    const box = h('input', { type: 'checkbox', 'data-k': 'meet', onchange: () => this.on.agent(box.checked ? 'meet-on' : 'meet-off') });
    box.checked = on;
    return h('label', { class: 'wish-share' }, box, h('span', {}, h('b', {}, BRING.meet), h('small', {}, BRING.meetMore)));
  }

  // ---------------------------------------------------------------- without one

  private nobody(): (Node | null)[] {
    const row = (art: IconName, label: string, more: string, fn: () => void) => cut(h('button', { type: 'button', class: 'row big', 'data-k': label, onclick: fn }, icon(art, 34), h('span', {}, h('b', {}, label), h('small', {}, more))), 'card', { bite: 9 });
    return [words(BRING.noneLead, 'lead'), h('div', { class: 'rows' }, row('leaf', BRING.sketch, BRING.sketchMore, () => this.on.agent('sketch')), row('speech', BRING.borrow, BRING.borrowMore, () => this.go('borrow')), row('bell', BRING.wish, BRING.wishMore, () => this.on.agent('wish')))];
  }

  private recipe(a: AgentCard): (Node | null)[] {
    const b = a.bench, hat = this.hat || b.kind === 'hat', want = hat ? { kind: 'hat' as const, spot: null, size: 0.9 } : { kind: 'thing' as const, spot: b.spot, size: b.size, hangs: b.hangs, asks: b.asks };
    const field = new Field({ label: RECIPE.what, ghosts: RECIPE.ghosts, max: 200, submit: () => undefined });
    if (this.wish) field.value = this.wish;
    field.box.addEventListener('input', () => { this.wish = field.box.value; });
    const place = h('p', { class: 'dim small' }, hat ? (this.hat ? RECIPE.forHat : `${RECIPE.full} ${RECIPE.forHat}`) : b.spot ? RECIPE.forSpot(b.where, b.size) : RECIPE.forIsle, ' ', b.kind === 'hat' ? null : quiet(this.hat ? RECIPE.spot : RECIPE.hat, () => { this.hat = !this.hat; this.redraw(); }));
    const get = press(RECIPE.copy, async () => { const text = recipe(field.value || field.hint, want); if (await copy(text)) { this.note = RECIPE.copied; this.trouble = null; } else this.trouble = { say: '', fix: text }; this.redraw(); }, 'board', { cls: 'big' });
    const box = h('textarea', { rows: 4, class: 'plain', 'aria-label': RECIPE.paste, placeholder: RECIPE.paste, spellcheck: false });
    const show = (text: string) => { const no = this.on.borrow(text, hat); if (!no) { this.note = ''; this.trouble = null; return; } this.trouble = { say: no.say, fix: no.fix.length ? recipeFix(no.fix) : '' }; this.redraw(); };
    // One tap where the browser lets a page read what was copied. Everywhere else there is the box.
    const paste = press(RECIPE.pasteShow, async () => { if (box.value.trim()) { show(box.value); return; } let text = ''; try { text = await navigator.clipboard.readText(); } catch { box.focus(); return; } box.value = text; show(text); }, 'board', { cls: 'big', key: 'show' });
    return [
      h('ol', { class: 'steps' },
        h('li', {}, h('div', {}, words(RECIPE.what), field.el, place)),
        h('li', {}, h('div', {}, words(this.note || RECIPE.give, this.note ? 'done-line' : ''), get)),
        h('li', {}, h('div', {}, box, paste, h('p', { class: 'why', role: 'alert' }, this.trouble?.say ?? ''), this.trouble?.fix ? this.copier(RECIPE.fix, this.trouble.fix, () => { this.note = RECIPE.fixed; }) : null))),
    ];
  }
}
