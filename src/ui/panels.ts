// Folded paper, kept in your pockets. One sheet is out at a time.
import type { PanelData, PanelKind, Settings, UiEvents } from './contract.ts';
import { invitation } from './invitation.ts';
import { buildSheet } from './contributions.ts';
import { peopleSheet } from './people.ts';
import { NotebookUI, agentManagement } from './notebook.ts';
import { currentTown } from '../net/town.ts';
import { ChatView } from './chat.ts';
import { CHAT, CONNECTION } from './words.ts';
import type { Isle } from '../../shared/isle.ts';
import { isleWords } from '../../shared/room.ts';
import { friendlyName, readName } from '../../shared/words.ts';
import { HATS } from '../play/hats.ts';
import { FURS } from '../play/beaver.ts';
import { Field } from './compose.ts';
import { cut } from './cut.ts';
import type { Stock } from './cut.ts';
import { copy, h } from './dom.ts';
import { icon } from './icons.ts';
import type { IconName } from './icons.ts';
import { ABOUT, AGENT, BEADS, BUILD, COMMON, CONTROLS, ISLE, LAKE, ME, MENU, NEWS, PANEL, SETTINGS, SOURCE, SUPPORT, WISHES, time } from './words.ts';

/** The dyes the save file deals out to newcomers, in the order ME.scarves names them. */
const SCARVES = ['#3c4a86', '#c4473a', '#d08a2e', '#4d7f57', '#8a4f7d', '#2f7f8c', '#d9899f', '#e8dfca', '#2c2b35'];

type Press = () => void;
const words = (text: string, cls = '') => h('p', { class: cls }, text);
const press = (label: string, fn: Press, stock: Stock = 'board', more: { icon?: IconName; key?: string; cls?: string } = {}) =>
  cut(h('button', { type: 'button', class: `${stock === 'board' ? 'peg' : 'slip'} ${more.cls ?? ''}`, 'data-k': more.key ?? label, onclick: fn }, more.icon ? icon(more.icon, 22) : null, h('span', {}, label)), stock);
const quiet = (label: string, fn: Press) => h('button', { type: 'button', class: 'quiet', 'data-k': label, onclick: fn }, label);
const section = (title: string, ...kids: (Node | null)[]) => h('section', {}, h('h3', {}, title), ...kids);

/** The server counts what is left in seconds. */
export function leftWords(seconds: number | undefined): string | null {
  if (seconds === undefined) return null;
  const m = Math.floor(seconds / 60);
  return m < 1 ? time.soon : m < 60 ? time.minutes(m) : time.hours(Math.floor(m / 60), m % 60);
}

export class Panels {
  readonly chat: ChatView;
  private notebookView: NotebookUI | null = null;
  notebook(): Node[] { return [(this.notebookView ??= new NotebookUI()).open()]; }
  readonly el = h('section', { class: 'sheet late', role: 'dialog', 'aria-modal': 'true' });
  kind: PanelKind | null = null;
  data: PanelData | null = null;
  /** Told whenever a sheet comes out or is put away. */
  changed: (kind: PanelKind | null) => void = () => {};
  private readonly on: UiEvents;
  private readonly title = h('h2', { tabindex: '-1' });
  private readonly body = h('div', { class: 'body' });
  private readonly back: HTMLButtonElement;
  private from: HTMLElement | null = null;
  private sig = '';
  private guessing = true;
  private pasting = false;
  private deleting: string | null = null;
  private shareWish = false;

  constructor(on: UiEvents) {
    this.on = on;
    this.chat = new ChatView(on);
    this.back = h('button', { type: 'button', class: 'round', 'aria-label': COMMON.back, onclick: () => this.ask('menu') }, icon('back', 18));
    const close = h('button', { type: 'button', class: 'round', 'aria-label': COMMON.close, onclick: () => this.close() }, icon('close', 18));
    const head = h('header', {}, this.back, this.title, close);
    this.el.append(h('i', { class: 'fold' }), head, this.body);
    cut(this.el, 'sheet', { bite: 24, seed: 4, mouthful: matchMedia('(max-width: 559px) and (orientation: portrait)').matches ? 'top' : 'left' });
    this.el.hidden = true;
    // Pull it down to put it away.
    let y0 = 0, pulling = false;
    head.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' || (e.target as Element).closest('button')) return; pulling = true; y0 = e.clientY; head.setPointerCapture(e.pointerId); });
    head.addEventListener('pointermove', (e) => { if (pulling) this.el.style.translate = `0 ${Math.max(0, e.clientY - y0)}px`; });
    const up = (e: PointerEvent) => { if (!pulling) return; pulling = false; this.el.style.translate = ''; if (e.type === 'pointerup' && e.clientY - y0 > 80) this.close(); };
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
    this.el.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const all = [...this.el.querySelectorAll<HTMLElement>('button, a[href], textarea, input')].filter((x) => x.offsetParent !== null), first = all[0], last = all[all.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === this.title)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    });
  }

  /** Ask the game for a panel. If it says nothing, open with what we last knew. */
  ask(kind: PanelKind): void {
    this.on.open(kind);
    if (this.kind !== kind && this.data) this.show(kind);
  }

  show(kind: PanelKind | null): void {
    if (!kind || !this.data) {
      if (!this.kind) return;
      this.kind = null;
      this.el.hidden = true;
      this.changed(null);
      const back = this.from;
      this.from = null;
      if (back?.isConnected) back.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    const opening = this.kind !== kind;
    if (!this.kind) { const a = document.activeElement; this.from = a instanceof HTMLElement && a.matches(':focus-visible') && !this.el.contains(a) && a !== document.body ? a : null; }
    if (opening) { this.sig = ''; this.pasting = false; this.shareWish = false; }
    this.kind = kind;
    this.refresh();
    this.changed(kind);
    if (!opening) return;
    this.el.hidden = false;
    this.body.scrollTop = 0;
    this.title.focus({ preventScroll: true });
    if (kind === 'say') this.chat.focus();
  }

  close(): void { if (!this.kind) return; this.show(null); this.on.close(); }

  /** Rebuild only when something a person could see has changed, and keep their place. */
  refresh(): void {
    const { kind, data } = this;
    if (!kind || !data) return;
    if (data.guessing !== undefined) this.guessing = data.guessing;
    if (kind === 'say' && this.sig === String(this.chat.live)) return;
    if(kind === 'notebook' && this.sig)return;
    const { left, ...agent } = data.agent, sig = JSON.stringify([kind, kind === 'menu' || kind === 'agent' ? [agent, leftWords(left)] : kind === 'say' ? [agent.state, agent.name] : 0, this.pasting, this.guessing, this.deleting, kind === 'menu' ? { ...data, agent: 0 } : kind === 'agent' ? 0 : { ...data, agent: 0 }]);
    if (sig === this.sig) return;
    const again = this.sig !== '', active = this.body.contains(document.activeElement) ? document.activeElement : null, k = active?.getAttribute('data-k') ?? null, top = this.body.scrollTop;
    const typed = again ? [...this.body.querySelectorAll('textarea')].map((b) => b.value) : [], typing = active instanceof HTMLTextAreaElement ? [...this.body.querySelectorAll('textarea')].indexOf(active) : -1;
    this.sig = kind === 'say' ? String(this.chat.live) : sig;
    this.title.textContent = kind === 'say' && this.chat.live && !data.me.friends ? CHAT.title : PANEL[kind];
    this.el.setAttribute('aria-label', this.title.textContent);
    this.el.dataset.kind = kind;
    this.back.hidden = kind === 'menu';
    const kids = (this[kind] as () => (Node | null)[]).call(this);
    this.body.replaceChildren(...kids.filter((x): x is Node => x !== null));
    this.body.scrollTop = top;
    const boxes = this.body.querySelectorAll('textarea');
    typed.forEach((v, i) => { const b = boxes[i]; if (b && v) { b.value = v; b.dispatchEvent(new Event('input')); } });
    if (typing >= 0) boxes[typing]?.focus({ preventScroll: true });
    else if (k) this.body.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
    else if (active) this.title.focus({ preventScroll: true });
  }

  invite(): Node[] { return invitation(this.data!.me.friendLink); }
  build(): Node[] { return buildSheet(this.data!.made, this.on); }
  people(): Node[] { return peopleSheet(this.data!.people, this.on); }

  private field(label: string, ghosts: readonly string[], go: string, submit: (text: string) => string | void, max = 160): HTMLElement {
    const why = h('p', { class: 'why', role: 'alert' });
    const f = new Field({ label, ghosts, max, submit: (text) => { why.textContent = submit(text) ?? ''; } });
    return h('div', { class: 'ask' }, f.el, press(go, () => f.go()), why);
  }

  private copier(label: string, what: 'friend' | 'key' | 'invitation', text: () => string, stock: Stock = 'board', done = COMMON.copied): HTMLElement {
    const by = h('p', { class: 'byhand', hidden: true });
    const b = press(label, async () => {
      const ok = await copy(text()), span = b.querySelector('span')!;
      if (ok) { span.textContent = done; b.classList.add('done'); setTimeout(() => { span.textContent = label; b.classList.remove('done'); }, 2200); } else { by.replaceChildren(COMMON.copyByHand, h('code', {}, text())); by.hidden = false; }
      this.on.copied(what);
    }, stock, { cls: 'big' });
    b.setAttribute('aria-live', 'polite');
    return h('div', { class: 'copier' }, b, by);
  }

  /* ---------- One method per sheet. Each returns what goes on it. ---------- */

  menu(): Node[] {
    const { agent, isle, isles, news, company, me } = this.data!, name = agent.name || AGENT.someone;
    const mood = { none: MENU.agentNone, invited: MENU.agentInvited, knocking: MENU.agentKnocking, here: MENU.agentHere(name, leftWords(agent.left)), quiet: MENU.agentQuiet(name) }[agent.state];
    const big = (kind: PanelKind, art: IconName, sub: string, cls = '') => cut(h('button', { type: 'button', class: `row big ${cls}`, 'data-k': kind, onclick: () => this.ask(kind) }, icon(art, 34), h('span', {}, h('b', {}, PANEL[kind]), h('small', {}, sub))), cls ? 'cloth' : 'card', { stitch: !!cls, bite: 9 });
    const row = (kind: PanelKind, art: IconName, sub = '') => h('button', { type: 'button', class: 'row', 'data-k': kind, onclick: () => this.ask(kind) }, icon(art, 22), h('span', {}, h('b', {}, PANEL[kind]), sub ? h('small', {}, sub) : null));
    return [
      row('build', 'leaf'),
      words(company, 'company'),
      h('div', { class: 'rows' }, big('agent', 'light', mood, 'indigo'), big('isle', 'isle', isle.islands.length ? ISLE.all : MENU.isleNone), big('lake', 'boat', MENU.lake(isles.length))),
      h('div', { class: 'rows two' }, row('say', 'speech'), row('wishes', 'leaf'), row('news', 'bell', news.length ? MENU.news(news.length) : ''), row('beads', 'thread'), row('me', 'paw'), row('settings', 'cog'), row('about', 'bite')),
      row('notebook','leaf'), quiet(BUILD.landing, () => this.on.build('landing')),
      h('div', { class: 'friend' }, press(ME.friend, () => this.on.meet('invite'), 'card')), ...tipJar(),
    ];
  }

  agent(): (Node | null)[] {
    const { agent } = this.data!, name = agent.name || AGENT.someone, on = this.on;
    const paste = this.pasting
      ? h('div', { class: 'paste' }, words(AGENT.paste), this.pasteBox())
      : quiet(AGENT.chatOnly, () => { this.pasting = true; this.refresh(); });
    const meet = agent.friends && (agent.state === 'here' || agent.state === 'quiet') ? this.toggle(AGENT.meet, AGENT.meetMore, agent.meet, (v) => on.agent(v ? 'meet-on' : 'meet-off')) : null;
    switch (agent.state) {
      case 'none': return [words(AGENT.none, 'lead'), this.connection(), h('ul', { class: 'stitched' }, ...AGENT.facts.map((f) => h('li', {}, f))), press(AGENT.invite, () => on.agent('invite'), 'board', { icon: 'light', cls: 'big' }), paste,agentManagement()];
      case 'invited': {
        const text = () => agent.invitation ?? '';
        const code = agent.code ? cut(h('div', { class: 'pass' }, h('b', {}, AGENT.elsewhere), h('div', { class: 'letters', role: 'img', 'aria-label': `${AGENT.code}: ${[...agent.code].join(' ')}` }, ...[...agent.code].map((c) => h('span', {}, c))), this.sender(text)), 'cloth', { stitch: true, bite: 12 }) : null;
        return [words(AGENT.give, 'lead'), this.copier(AGENT.copy, 'invitation', text), code, words(AGENT.waiting, 'dim'), paste];
      }
      case 'knocking': return [words(AGENT.knock(name), 'lead'), words(AGENT.words), cut(h('div', { class: 'pair' }, h('span', {}, agent.match ?? '')), 'cloth', { stitch: true, bite: 12 }), words(AGENT.ask, 'dim'), h('div', { class: 'choices' }, press(AGENT.mine, () => on.agent('mine')), press(AGENT.notMine, () => on.agent('not-mine'), 'card'))];
      case 'here': { const left = leftWords(agent.left); return [words(AGENT.here(name), 'lead'), left ? words(AGENT.left(left)) : null, press(AGENT.talk(name), () => on.agent('talk'), 'board', { icon: 'speech', key: 'talk', cls: 'big' }), words(AGENT.hereMore),press(CONNECTION.remember,()=>on.agent('remember'),'card'),meet, press(AGENT.home, () => on.agent('home'), 'card'),agentManagement()]; }
      case 'quiet': return [words(AGENT.quiet(name), 'lead'), words(CONNECTION.wake), meet, press(AGENT.home, () => on.agent('home'), 'card'),agentManagement()];
    }
  }

  private connection(): HTMLElement {
    const url=(currentTown()??location.origin)+'/mcp',select=h('select',{'aria-label':CONNECTION.choose},...['Claude Code','Codex','Claude app','ChatGPT app','Something else'].map(name=>h('option',{},name))),detail=h('div',{});
    const show=()=>{const n=select.selectedIndex,text=n===0?`claude mcp add --transport http nearly ${url}`:n===1?`codex mcp add nearly --url ${url}\ncodex mcp login nearly`:url;detail.replaceChildren(words([CONNECTION.code,CONNECTION.codex,CONNECTION.claude,CONNECTION.chatgpt,CONNECTION.other][n]!),h('pre',{},text),this.copier(CONNECTION.copy,'invitation',()=>text,'card'));};select.onchange=show;show();return section(CONNECTION.choose,select,detail,words(CONNECTION.remembered,'dim'));
  }

  private pasteBox(): HTMLElement {
    const box = h('textarea', { rows: 4, class: 'plain', 'aria-label': AGENT.pasteLabel, placeholder: AGENT.pasteLabel, spellcheck: false });
    return h('div', { class: 'ask' }, box, press(AGENT.pasteGo, () => { if (box.value.trim()) this.on.agent('paste', box.value); }));
  }

  /** On a phone this opens the usual share sheet, which can reach your own computer. Elsewhere it copies. */
  private sender(text: () => string): HTMLElement {
    if (!navigator.share) return this.copier(AGENT.send, 'invitation', text, 'card', AGENT.sent);
    return press(AGENT.send, () => { navigator.share({ text: text() }).then(() => this.on.copied('invitation'), () => { /* they changed their mind */ }); }, 'card', { cls: 'big' });
  }

  isle(): (Node | null)[] {
    const { isle } = this.data!, on = this.on;
    const opener = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => { const file = opener.files?.[0]; if (file) on.isle('open-file', file.size > 1_000_000 ? '' : await file.text()); opener.value = ''; } });
    const open = press(ISLE.open, () => opener.click(), 'card');
    const git = section(ISLE.git, words(isle.repo ? ISLE.gitLinked(isle.repo) : ISLE.gitMore), isle.repo ? null : this.field(ISLE.gitField, [ISLE.gitGhost], ISLE.gitGo, (text) => {
      const repo = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(text)?.[1];
      if (!repo || repo === ISLE.gitGhost) return ISLE.gitBad;
      on.isle('link', repo);
    }, 120));
    const gone = isle.removed ? h('div', { class: 'gone' }, h('b', {}, ISLE.removed(isle.removed.isle.name)), press(ISLE.restore, () => on.isle('restore'), 'card', { key: 'restore' })) : null;
    const back = isle.islands.length ? quiet(`‹ ${ISLE.all}`, () => { this.deleting = null; on.isle('list'); }) : null;
    // The list. Every island is drawn from its own file, so you know it before you read its name.
    if (!isle.selected && !isle.fresh && isle.islands.length) return [
      words(ISLE.worlds, 'lead'), press(ISLE.new, () => on.isle('start'), 'board', { icon: 'isle', key: 'new', cls: 'big' }),
      h('ul', { class: 'mine' }, ...isle.islands.map((i) => cut(h('li', {}, drawIsle(i.isle), h('div', {}, h('b', {}, i.isle.name), h('p', {}, i.id === isle.here ? ISLE.here : isleWords(i.isle)), h('small', {}, i.pending ? ISLE.waiting : ISLE.doors[i.isle.door])),
        h('div', { class: 'choices' }, i.id === isle.here ? null : press(ISLE.go, () => on.sail(i.id), 'board', { key: `go-${i.id}` }), quiet(ISLE.tools, () => on.isle('select', i.id)))), 'card', { bite: 9 }))),
      gone, h('div', { class: 'choices' }, open, opener),
    ];
    // A new one, first or eighth.
    if (!isle.exists) return [
      back, words(ISLE.none, 'lead'), this.field(ISLE.field, ISLE.ghosts, ISLE.start, (text) => on.isle('start', text)), isle.islands.length ? words(ISLE.newMore, 'dim') : null, words(ISLE.honest, 'dim'),
      section(ISLE.or, h('div', { class: 'seeds' }, ...ISLE.seeds.map((s) => cut(h('button', { type: 'button', class: 'seed', onclick: () => on.isle('start', s.words) }, islet(s.shape), h('b', {}, s.name)), 'card', { bite: 9 })))),
      gone, h('div', { class: 'choices' }, open, opener), isle.islands.length ? null : git,
    ];
    // One of them, and everything you can do to it.
    const doors = (['me', 'link', 'open'] as const).map((d) => ({ on: isle.door === d, label: ISLE.doors[d], fn: () => on.isle(`door-${d}`) }));
    const id = isle.selected!, here = isle.here === id, own = isle.islands.find((i) => i.id === id)!;
    return [
      back, h('div', { class: 'named' }, drawIsle(own.isle), h('b', {}, isle.name)),
      h('div', { class: 'choices' }, here ? press(ISLE.change, () => on.isle('change'), 'board', { key: 'change' }) : press(ISLE.go, () => on.isle('go'), 'board', { icon: 'boat', key: 'go' }), here ? press(ISLE.leave, () => on.isle('leave'), 'card') : null, press(ISLE.copy, () => on.isle('copy'), 'card')),
      here ? null : words(ISLE.changeHere, 'dim'),
      section(ISLE.name, this.field(ISLE.name, [isle.name], ISLE.rename, (name) => on.isle('rename', name), 40)),
      section(ISLE.door, this.oneOf(ISLE.door, doors)),
      section(ISLE.file, words(ISLE.fileMore), h('div', { class: 'choices' }, press(ISLE.save, () => on.isle('save-file'), 'card'))),
      git, section(ISLE.agent, words(ISLE.agentMore)),
      this.deleting === id
        ? section(ISLE.confirm(isle.name), words(ISLE.confirmMore), isle.repo ? words(ISLE.gitUntouched) : null, h('div', { class: 'choices' }, press(ISLE.cancel, () => { this.deleting = null; this.refresh(); }, 'board', { key: 'keep' }), press(ISLE.confirmGo, () => { this.deleting = null; on.isle('delete'); }, 'card', { key: 'delete' })))
        : section('', quiet(ISLE.remove, () => { this.deleting = id; this.refresh(); this.body.scrollTop = this.body.scrollHeight; })),
    ];
  }

  lake(): Node[] {
    const { isles, isle } = this.data!;
    if (!isles.length) return [h('div', { class: 'still' }, icon('boat', 64)), words(LAKE.empty, 'lead'), isle.exists ? null! : press(LAKE.start, () => this.ask('isle'), 'board', { icon: 'isle', cls: 'big' })].filter(Boolean);
    return [words(LAKE.intro, 'lead'), h('ul', { class: 'isles' }, ...isles.map((c) => {
      const lamp = h('i', { class: 'lamp', style: `--hue:${Math.round(c.hue)}` });
      return h('li', {}, lamp, h('div', {}, h('b', {}, c.name), h('p', {}, c.what), h('small', {}, [c.maker ? LAKE.by(c.maker) : '', c.repo ? LAKE.from(c.repo) : ''].filter(Boolean).join(', '))), (() => { const b = press(LAKE.go, () => this.on.sail(c.id), 'card', { key: `sail-${c.id}` }); b.setAttribute('aria-label', `${LAKE.go}: ${c.name}`); return b; })());
    }))];
  }

  beads(): (Node | null)[] {
    const { beads } = this.data!, on = this.on;
    const flip = (go: boolean) => { this.guessing = go; on.bead('', go ? 'start' : 'stop'); this.refresh(); };
    return [
      words(this.guessing ? BEADS.intro : BEADS.stopped, 'lead'),
      beads.length ? h('ul', { class: 'beads' }, ...beads.map((b) => h('li', {}, bead(b.strength, b.id), h('div', {}, h('b', {}, b.label), h('p', {}, b.why)), (() => { const x = quiet(BEADS.notMe, () => on.bead(b.id, 'not-me')); x.dataset.k = `bead-${b.id}`; x.setAttribute('aria-label', `${BEADS.notMe}: ${b.label}`); return x; })()))) : this.guessing ? h('div', { class: 'still' }, icon('thread', 64), words(BEADS.empty)) : null,
      h('div', { class: 'choices' }, press(this.guessing ? BEADS.stop : BEADS.start, () => flip(!this.guessing), 'card', { key: 'guess' }), quiet(BEADS.forget, () => on.bead('', 'forget-all'))),
    ];
  }

  me(): Node[] {
    const { me } = this.data!, on = this.on, why = h('p', { class: 'why', role: 'alert' });
    const input = h('input', { type: 'text', value: me.name, maxlength: 20, 'aria-label': ME.name, autocomplete: 'off', spellcheck: false, 'data-k': 'name' });
    const save = (text: string) => { if (text.trim() === this.data!.me.name) return; const r = readName(text); why.textContent = r.ok ? '' : r.why; if (r.ok) on.dress(this.data!.me.coat, r.name); };
    input.addEventListener('change', () => save(input.value));
    input.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); if (e.key === 'Enter') input.blur(); });
    const swatches = (label: string, names: readonly string[], colours: readonly string[], now: number, pick: (n: number) => void, art: 'fur' | 'scarf') => section(label, h('div', { class: `swatches ${art}`, role: 'radiogroup', 'aria-label': label }, ...colours.map((c, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === now), 'aria-label': names[i], title: names[i], 'data-k': `${art}${i}`, style: `--c:${c}`, onclick: () => pick(i) }, swatch(art)))));
    return [
      section(ME.name, h('div', { class: 'naming' }, input, quiet(ME.another, () => { const n = friendlyName(); input.value = n; save(n); })), why),
      swatches(ME.fur, FURS.map((f) => f.name), FURS.map((f) => f.coat), me.coat.fur, (fur) => on.dress({ ...this.data!.me.coat, fur }, null), 'fur'),
      swatches(ME.scarf, ME.scarves, SCARVES, SCARVES.indexOf(me.coat.scarf.toLowerCase()), (i) => on.dress({ ...this.data!.me.coat, scarf: SCARVES[i]! }, null), 'scarf'),
      section(ME.hat, h('div', { class: 'choices hats', role: 'radiogroup', 'aria-label': ME.hat }, ...[{ id: null, name: ME.noHat }, ...HATS].map((hat) => { const b = press(hat.name, () => on.dress({ ...this.data!.me.coat, hat: hat.id }, null), 'card', { key: `hat-${hat.id ?? 'none'}` }); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String((me.coat.hat ?? null) === hat.id)); return b; }))),
      cut(h('div', { class: 'invite' }, icon('friend', 44), h('div', {}, h('b', {}, ME.friend), words(ME.friendMore)), press(ME.friend, () => this.on.meet('invite'), 'card')), 'card', { bite: 14 }),
      cut(h('div', { class: 'secret' }, icon('key', 34), h('div', {}, h('b', {}, ME.key), words(ME.keyMore), this.copier(ME.keyGo, 'key', () => me.keyLink, 'cloth'))), 'cloth', { stitch: true, bite: 12 }),
      me.others?.length ? section(ME.others, words(ME.othersMore), h('div', { class: 'choices' }, ...me.others.map((name, i) => press(ME.be(name), () => on.swap(i), 'card', { key: `be-${i}` })))) : null!,
    ].filter(Boolean);
  }

  say(): (Node | null)[] {
    const { phrases, me, agent } = this.data!, on = this.on;
    const talk = agent.state === 'here' ? press(AGENT.talk(agent.name || AGENT.someone), () => on.agent('talk'), 'board', { icon: 'light', key: 'talk', cls: 'big' }) : null;
    const lines = this.chat.live ? this.chat.sheet(me.friends, this.data!.settings.chat !== false) : [];
    return [...lines, h('div', { class: 'phrases' }, ...phrases.map((p, i) => press(p, () => on.phrase(i), 'card'))), talk];
  }

  wishes(): Node[] {
    const { wishes, me } = this.data!;
    const box = h('input', { type: 'checkbox', 'data-k': 'wish-share', onchange: () => { this.shareWish = box.checked; } });
    box.checked = this.shareWish;
    const form = this.field(WISHES.field, WISHES.ghosts, WISHES.go, (text) => {
      this.on.submit('wish', text, !me.friends && box.checked);
      this.shareWish = box.checked = false;
      const b = form.querySelector('textarea')!; b.value = ''; b.dispatchEvent(new Event('input'));
    });
    if (!me.friends) form.insertBefore(h('label', { class: 'wish-share' }, box, WISHES.share), form.children[1] ?? null);
    const shown = wishes.filter(w => w.text), hidden = wishes.length - shown.length;
    const cards = shown.sort((a, b) => b.at - a.at).map(w => cut(h('li', { class: w.state },
      h('b', {}, w.text), h('small', {}, WISHES.states[w.state]),
      w.public ? words(WISHES.backing(w.paws ?? 0), 'dim') : null,
      w.public && !w.by && w.state === 'waiting' ? w.backed ? words(WISHES.backed) : quiet(WISHES.back, () => this.on.backWish?.(w.id)) : null,
      w.note ? words(w.note) : null), 'card', { bite: 9 }));
    return [words(WISHES.intro, 'lead'), form, ...(hidden ? [words(WISHES.others(hidden), 'dim')] : []), cards.length ? h('ul', { class: 'wishes' }, ...cards) : words(WISHES.empty, 'dim')];
  }

  news(): Node[] {
    const { news } = this.data!;
    if (!news.length) return [h('div', { class: 'still' }, icon('bell', 64)), words(NEWS.empty, 'lead')];
    const art: Record<PanelData['news'][number]['kind'], IconName> = { answered: 'bell', raised: 'bite', changed: 'thread', hung: 'leaf', thrown: 'hop', built: 'isle', visited: 'boat' };
    return [h('ul', { class: 'news' }, ...[...news].sort((a, b) => b.at - a.at).map((n) => h('li', {}, icon(art[n.kind], 26), h('p', {}, n.text))))];
  }

  settings(): Node[] {
    const s = this.data!.settings;
    const flick = (key: 'sound' | 'quietPond' | 'steady' | 'tapToHold' | 'bigText') => this.toggle(SETTINGS[key][0], SETTINGS[key][1], s[key], (v) => this.set(key, v));
    const tiers = (['low', 'mid', 'high'] as const).map((q) => ({ on: s.quality === q, label: SETTINGS.qualities[q], fn: () => this.set('quality', q) }));
    return [h('div', { class: 'keys' }, h('b', {}, CONTROLS.keys), h('dl', { class: 'keylist' }, ...CONTROLS.list.flatMap(([key, does]) => [h('dt', {}, h('kbd', {}, key)), h('dd', {}, does)]))), flick('sound'), flick('quietPond'), flick('steady'), flick('tapToHold'), flick('bigText'), this.toggle(CHAT.setting, CHAT.hint, s.chat !== false, v => this.set('chat', v)), this.toggle(...SETTINGS.pulse, s.pulse !== false, v => this.set('pulse', v)), section(SETTINGS.quality, this.oneOf(SETTINGS.quality, tiers), words(SETTINGS.qualityMore, 'dim'))];
  }
  /** Shown at once; the game hears about it in the same breath. */
  private set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.data = { ...this.data!, settings: { ...this.data!.settings, [key]: value } };
    this.refresh();
    this.on.setting(key, value);
  }

  about(): Node[] {
    return [
      words(ABOUT.story, 'lead'),
      section(ABOUT.open, words(ABOUT.openMore), h('p', {}, h('a', { href: SOURCE, target: '_blank', rel: 'noreferrer' }, ABOUT.source))),
      section(ABOUT.own, words(ABOUT.ownMore), h('p', {}, h('a', { href: ABOUT.ownUrl, target: '_blank', rel: 'noreferrer' }, ABOUT.ownGo))), ...tipJar(),
      section(ABOUT.kept, h('ul', { class: 'stitched' }, ...ABOUT.keptMore.map((t) => h('li', {}, t)))),
    ];
  }

  /* ---------- Fittings ---------- */

  private toggle(label: string, more: string, on: boolean, set: (v: boolean) => void): HTMLElement {
    return h('button', { type: 'button', role: 'switch', class: 'toggle', 'aria-checked': String(on), 'data-k': label, onclick: () => set(!on) }, h('span', {}, h('b', {}, label), more ? h('small', {}, more) : null), h('span', { class: 'slot', 'aria-hidden': 'true' }, peg(), h('em', {}, on ? SETTINGS.on : SETTINGS.off)));
  }
  private oneOf(label: string, list: { on: boolean; label: string; fn: Press }[]): HTMLElement {
    return h('div', { class: 'oneof', role: 'radiogroup', 'aria-label': label }, ...list.map((o) => { const b = cut(h('button', { type: 'button', role: 'radio', class: o.on ? 'peg' : 'slip', 'aria-checked': String(o.on), 'data-k': o.label, onclick: o.fn }, h('span', {}, o.label)), o.on ? 'board' : 'card'); return b; }));
  }
}

/* ---------- Little drawings ---------- */
function art(box: string, inner: string, cls = ''): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', box);
  svg.setAttribute('aria-hidden', 'true');
  if (cls) svg.setAttribute('class', cls);
  svg.innerHTML = inner;
  return svg;
}
/** The sawn end of a peg, for switches. */
const peg = () => art('0 0 32 32', '<path fill="#24140c" d="M16 1.4L22.4 2.6L27.8 6.6L30.6 13L30.2 20L26.4 26.4L20 30L12.6 30.2L6 26.8L2 20.8L1.6 13.4L4.8 6.8L10 2.8Z"/><path fill="#e3bd84" d="M16 4.4L21.4 5.4L25.6 8.8L27.6 13.6L27 19.6L24 24.4L18.8 27L13 27L8 24.2L4.8 19.8L4.6 13.6L7.4 8.6L11.4 5.4Z"/><path fill="none" stroke="#b07a46" stroke-width="1.3" d="M16.4 9.4L21 11.4L22.4 16L20.4 20.6L16 22.4L11.4 20.6L9.6 16L11.6 11.2ZM16 13.6L18 15.4L17.2 18L14.8 18L14 15.4Z"/>');
function bead(strength: number, seed: string): SVGSVGElement {
  const r = 7 + Math.min(1, Math.max(0, strength)) * 8, tone = ['#c4473a', '#d08a2e', '#4d7f57', '#2f7f8c', '#8a4f7d', '#a8794a'][(seed.charCodeAt(0) + seed.length) % 6]!;
  const p = (k: number) => Array.from({ length: 11 }, (_, i) => { const a = (i / 11) * 6.283; return `${(20 + Math.cos(a) * k * (0.94 + ((i * 7) % 5) * 0.03)).toFixed(1)} ${(20 + Math.sin(a) * k).toFixed(1)}`; }).join('L');
  return art('0 0 40 40', `<path d="M${p(r + 1.6)}Z" fill="#2a1710"/><path d="M${p(r)}Z" fill="${tone}"/><path d="M${p(r * 0.3)}Z" fill="#2a1710"/><path d="M${(20 - r * 0.6).toFixed(1)} ${(20 - r * 0.25).toFixed(1)}L${(20 - r * 0.15).toFixed(1)} ${(20 - r * 0.68).toFixed(1)}" stroke="#fff3d6" stroke-width="1.8" fill="none"/>`, 'bead');
}
const swatch = (kind: 'fur' | 'scarf') => kind === 'fur'
  ? art('0 0 44 44', '<path fill="#2a1710" d="M10 9L16 12L22 10.4L28 12L34 9L38.4 13.4L37 20L38.6 28L33.4 36.4L22 40.4L10.6 36.4L5.4 28L7 20L5.6 13.4Z"/><path class="c" d="M11 11.6L16.4 14.4L22 13L27.6 14.4L33 11.6L35.8 14.4L34.6 20.4L36 27.6L31.8 34.4L22 38L12.2 34.4L8 27.6L9.4 20.4L8.2 14.4Z"/><path fill="#1a0f0a" d="M14.6 21.4L17 20.6L18 23L15.6 24ZM29.4 21.4L27 20.6L26 23L28.4 24ZM19 26.6L25 26.6L22.6 29.8L21.4 29.8Z"/><path fill="#fff3d6" d="M19.8 31L24.2 31L24 35L22.2 35L22 32L21.8 35L20 35Z"/>')
  : art('0 0 44 44', '<path fill="#2a1710" d="M4.6 11.6L22 16.6L39.4 11.4L41 20.2L29.4 25L31.8 39.6L19.4 40.4L18.6 25.6L3 20.4Z"/><path class="c" d="M6.8 14.2L22 18.8L37.2 14L38.4 18.6L22 23.6L5.6 18.8ZM21 25.4L26.8 24L29.2 37.4L21.8 38Z"/><path stroke="#fff3d6" stroke-width="1.4" stroke-dasharray="2.6 2.4" fill="none" d="M9 16.8L22 20.8L35 16.8M23.6 27L25.8 35.6"/>');
/** Three little silhouettes for people who would rather point than type. */
/** A plain link out. Nothing is loaded from the other site until somebody chooses to go there. */
const tipJar = (): Node[] => (SUPPORT.url ? [section(SUPPORT.title, words(SUPPORT.more), cut(h('a', { class: 'peg tipjar', href: SUPPORT.url, target: '_blank', rel: 'noopener noreferrer', 'data-k': 'tip' }, icon('light', 22), h('span', {}, SUPPORT.go)), 'board'))] : []);

/** An island seen from the lake, drawn from its own recipe: its shape, its colours, its trees and whatever falls there. */
function drawIsle(i: Isle): SVGSVGElement {
  const land: Record<Isle['land']['shape'], string> = {
    round: 'M10 42L20 31L36 24L54 22L72 28L86 41L70 46L48 47L24 46Z', ring: 'M8 40L20 32L38 29L60 29L78 32L88 40L74 45L58 41L38 41L22 45Z', spire: 'M20 44L34 34L41 18L47 6L53 17L60 33L76 44L56 47L36 47Z',
    scatter: 'M6 43L14 34L26 32L33 43ZM36 45L46 26L58 25L64 45ZM68 43L76 36L86 37L91 43Z', crescent: 'M8 41L14 31L28 27L46 28L38 34L41 39L57 41L87 38L72 45L46 47L22 46Z', terrace: 'M8 45L14 38L28 38L30 31L42 31L44 23L58 23L60 31L70 31L72 38L84 38L90 45Z', cloud: 'M20 26L34 18L56 17L74 24L66 29L58 38L48 44L40 36L30 31Z',
  };
  const leaf = i.trees.kind === 'none' ? '' : [[34, 27], [50, 22], [63, 28]].slice(0, Math.min(3, Math.ceil(i.trees.count / 8))).map(([x, y]) => (i.trees.kind === 'pine' || i.trees.kind === 'crystal' ? `M${x! - 5} ${y! + 4}L${x} ${y! - 11}L${x! + 5} ${y! + 4}Z` : `M${x! - 6} ${y! - 3}L${x! - 3} ${y! - 10}L${x! + 3} ${y! - 10}L${x! + 6} ${y! - 3}L${x} ${y! + 2}Z`)).join('');
  const drops = i.falls.what === 'nothing' ? '' : [16, 32, 66, 80].map((x, k) => `M${x} ${6 + (k % 2) * 6}l${i.falls.way === 'sideways' ? '6 1' : '0 6'}`).join('');
  // This is written as markup, and a page can be pointed at a town somebody else runs. So only a plain colour gets in.
  const paint = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#6f9a37');
  return art('0 0 96 58', `<path fill="${paint(i.land.color)}" d="${land[i.land.shape] ?? land.round}"/>${i.land.shape === 'ring' ? `<path fill="${paint(i.water.color)}" d="M30 38L42 34L56 34L67 38L57 40.6L41 40.6Z"/>` : ''}${leaf ? `<path fill="${paint(i.trees.color)}" stroke="#2a1710" stroke-opacity=".35" d="${leaf}"/>` : ''}${drops ? `<path stroke="#3c4a86" stroke-width="2" fill="none" d="${drops}"/>` : ''}<path stroke="${paint(i.water.color)}" stroke-width="2.6" fill="none" d="M6 49L18 47.4L30 49M40 50L52 48.4L64 50M72 49L82 47.6L91 49M22 55L36 53.6L50 55M58 55L70 53.6L82 55"/>`, 'islet');
}
function islet(shape: string): SVGSVGElement {
  const water = '<path stroke="#2f7f8c" stroke-width="2.4" fill="none" d="M6 47L16 45.4L26 47M38 47.4L50 45.6L62 47.4M70 46.4L80 45L90 46.4M20 53L34 51.6L48 53M58 53L72 51.6L84 53"/>';
  const land: Record<string, string> = {
    ring: '<path fill="#4d6b34" d="M10 38L20 31L36 28.4L60 28.4L77 31.4L87 38L76 43.4L58 45.4L36 45.2L20 43Z"/><path fill="#2f7f8c" d="M30 37.4L42 33.6L57 33.6L67 37.6L57 40.6L41 40.4Z"/><path stroke="#3c4a86" stroke-width="2.2" fill="none" d="M34 28L34 19M44 25L44 11M54 27L54 15M64 24L64 9M25 24L25 14"/><path fill="#3c4a86" d="M31.4 20L34 15.6L36.6 20ZM41.4 12L44 7.6L46.6 12ZM51.4 16L54 11.6L56.6 16ZM61.4 10L64 5.6L66.6 10ZM22.4 15L25 10.6L27.6 15Z"/>',
    spire: '<path fill="#6d5a48" d="M22 43L33 36L39 21L47 6L54 19L59 33L74 43L58 45.8L36 45.6Z"/><path fill="#f3ead6" d="M41.4 16.6L47 6L52.4 15.4L49 18.6L46.4 15.6L43.6 19Z"/><path fill="#33502f" d="M28 41L32 31L36 41ZM62 42L66 31.4L70 42ZM54.6 34L58 24.4L61.4 34Z"/>',
    crescent: '<path fill="#4d6b34" d="M8 41L14 32L28 27.6L46 28.6L38 34L40 39L56 41.4L86 38.4L72 44.6L46 46.8L22 45.6Z"/><path fill="#7a4a2b" d="M27 30L28.6 17L31.4 17L31.4 30Z"/><path fill="#6f8f3a" d="M17 26L18.6 14L25 7.6L34 7L41 12.6L43 25L39.8 21L38 27L35 19L31.6 25L28 18.4L24.6 26L22 19.4Z"/><path fill="#e59a33" d="M56 25L59 23.6L62 25L61.4 29.4L56.6 29.4ZM71 18L73.6 16.8L76.2 18L75.6 22L71.6 22Z"/>',
  };
  return art('0 0 96 58', `${land[shape] ?? ''}${water}`, 'islet');
}
