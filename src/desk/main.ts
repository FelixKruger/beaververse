import { CHAT } from '../ui/words.ts';
import { h } from '../ui/dom.ts';
import { WAY_IN } from '../../shared/pulse.ts';
import type { Step } from '../../shared/pulse.ts';
import type { DeskCard, DeskDecision, DeskState } from '../../shared/desk.ts';
import { REASONS, UNDO_RULING_MS } from '../../shared/ruling.ts';
import type { TownSwitches } from '../../shared/ruling.ts';
import { choices, dropWords, steps, suggestion, switchLabels, titles, words, toOwner } from './words.ts';
import { townMap } from './map.ts';
import { NEED, THEMES, themeCalled } from '../../shared/together.ts';

const root = document.querySelector<HTMLElement>('#desk')!, notice = document.querySelector<HTMLElement>('#notice')!;
const demo = new URLSearchParams(location.search).has('example'), base = '/desk/api/';
let state: DeskState, timer: ReturnType<typeof setTimeout> | undefined, busy = false;

const paragraph = (text: string, cls = '') => h('p', { class: cls }, text);
const button = (text: string, act: () => void, cls = '', key?: string) => h('button', { type: 'button', class: cls, 'data-key': key, onclick: act }, text);
const group = (title: string, ...items: (Node | null)[]) => h('section', {}, h('h2', {}, title), ...items);

async function api<T>(path: string, data?: object): Promise<T> {
  const r = await fetch(base + path, { cache: 'no-store', ...(data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  } : {}) });
  const answer = await r.json();
  if (!r.ok) throw Object.assign(new Error(answer.why ?? words.unavailable), { status: r.status, setup: answer.setup === true });
  return answer as T;
}
function showNotice(message: string, undo?: () => void, age = 5000): void {
  clearTimeout(timer);
  notice.replaceChildren(h('span', { role: 'status' }, message), ...(undo ? [button(words.undo, undo, '', 'undo')] : []));
  notice.hidden = false;
  timer = setTimeout(() => { notice.hidden = true; }, age);
}

async function act(run: () => Promise<void>, focus = 'deck'): Promise<void> {
  if (busy) return;
  busy = true;
  const source = document.activeElement;
  document.querySelectorAll('button').forEach(b => b.disabled = true);
  try {
    await run();
    render();
    const destination = root.querySelector<HTMLElement>(`[data-key="${focus}"]`) ?? root.querySelector<HTMLElement>('[data-key=deck]');
    destination?.focus({ preventScroll: true });
    if (destination?.dataset.key === 'deck' && destination.getBoundingClientRect().top < (document.querySelector('.mast')?.getBoundingClientRect().bottom ?? 0)) {
      destination.closest('section')?.scrollIntoView({ block: 'start' });
    }
  } catch (error) {
    if ((error as { status?: number }).status === 401) signIn();
    else showNotice(error instanceof Error ? error.message : words.unavailable);
    if (source instanceof HTMLElement) source.focus({ preventScroll: true });
  } finally {
    busy = false;
    document.querySelectorAll('button').forEach(b => b.disabled = false);
  }
}

function signIn(setup = false): void {
  notice.hidden = true;
  const key = h('input', { name: 'key', id: 'owner-key', type: 'password', required: true, maxlength: 1024, autocomplete: 'current-password' });
  const status = h('p', { role: 'status', class: 'quiet' }, setup ? words.setup : words.configured);
  const go = h('button', { type: 'submit', class: 'primary' }, words.signIn);
  const form = h('form', { class: 'signin paper' }, status, setup ? null : h('label', { for: 'owner-key' }, words.key), setup ? null : key,
    setup ? null : go, h('a', { href: '/desk?example' }, words.demo));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    go.disabled = true;
    const value = key.value;
    key.value = '';
    try { await api('sign-in', { key: value }); state = await api<DeskState>('state'); render(); root.querySelector<HTMLElement>('[data-key=deck]')?.focus(); }
    catch (e) { status.textContent = (e as Error).message; key.focus(); }
    finally { go.disabled = false; }
  });
  root.replaceChildren(form);
  root.removeAttribute('aria-busy');
}

function answer(card: DeskCard, choice: 'yes' | 'no'): void {
  void act(async () => {
    const earlier = state;
    let stamp = '';
    if (demo) {
      const example: DeskDecision = { title: card.title, reversible: false, ruling: { at: Date.now(), id: card.id, stamp: 'example-answer', target: card.target, who: 'owner', choice, reason: 'owner', because: REASONS.owner } };
      state = { ...state, waiting: state.waiting.slice(1), waitingCount: state.waitingCount - 1, decisions: [example, ...state.decisions] };
    } else {
      const result = await api<{ desk: DeskState; undo: string }>('answer', { target: card.target, id: card.id, choice, stamp: card.stamp });
      state = result.desk; stamp = result.undo;
    }
    showNotice(words.changed, () => {
      void act(async () => {
        state = demo ? earlier : await api<DeskState>('undo', { stamp });
        showNotice(words.restored);
      });
    }, UNDO_RULING_MS);
  });
}

function deck(): HTMLElement {
  const chat = state.chat.cards[0], top = state.waiting[0], report = state.reports[0], total = state.waitingCount + state.reports.length + state.chat.cards.length;
  const head = h('div', { class: 'section-head' },
    h('h2', { tabindex: '-1', 'data-key': 'deck' }, titles.waiting),
    total ? h('small', {}, `${total} waiting`) : null);
  if (chat) {
    const decide = (action: 'allow' | 'week' | 'hide') => void act(async () => {
      state = await api<DeskState>('chat', { stamp: chat.stamp, action });
    });
    return h('section', {}, head, h('article', { class: 'deck-info paper' }, h('h3', {}, CHAT.reason),
      ...chat.samples.map(sample => h('div', { style: 'overflow-wrap:anywhere' }, ...sample.map((line, i) =>
        h('p', {}, h('small', {}, new Date(line.at).toLocaleString()), h('br'),
          i === sample.length - 1 ? h('strong', {}, CHAT.flagged + ' ') : null, h('b', {}, line.name + ' '), line.text)))),
      h('div', { class: 'buttons' }, button(CHAT.allow, () => decide('allow')), button(CHAT.week, () => decide('week')),
        button(words.hideBeaver, () => decide('hide')))));
  }
  if (report) {
    const resolve = (hide: boolean) => void act(async () => {
      state = await api<DeskState>('report', { id: report.id, newest: report.newest, hide });
    });
    return h('section', {}, head, h('article', { class: 'deck-info paper' }, h('h3', {}, report.line),
      h('div', { class: 'buttons' }, button(words.hideBeaver, () => resolve(true)), button(words.dismiss, () => resolve(false)))));
  }
  if (!top) return h('section', {}, head, paragraph(words.empty, 'empty paper'));
  const info = h('div', { class: 'deck-info' }, h('h3', {}, top.title),
    h('small', {}, top.target === 'piece' ? words.by(top.maker) : words.wished(top.maker)),
    paragraph(toOwner(top.because), 'quiet'),
    h('div', { class: 'buttons' }, button(words.yes, () => answer(top, 'yes'), 'primary'), button(words.no, () => answer(top, 'no'))));
  const preview = top.thing ? h('figure', { class: 'card-preview' }, h('figcaption', {}, words.picture)) : null;
  if (preview && top.thing) {
    const thing = top.thing;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      void import('./picture.ts').then(({ picture }) => {
        if (preview.isConnected) preview.replaceChildren(picture(thing, top.title, matchMedia('(prefers-color-scheme: dark)').matches));
      }).catch(() => { if (preview.isConnected) preview.replaceChildren(h('figcaption', {}, words.noPicture)); });
    }));
  }
  return h('section', {}, head, h('article', { class: `deck paper${preview ? ' has-preview' : ''}` }, preview, info));
}

function rows<T>(items: T[], row: (item: T) => HTMLElement): Node[] {
  const list = (from: T[]) => h('ul', { class: 'list' }, ...from.map(row));
  return items.length > 4 ? [list(items.slice(0, 4)), h('details', {}, h('summary', {}, words.more), list(items.slice(4)))] : [list(items)];
}

function takeBack(d: DeskDecision): void {
  void act(async () => {
    if (demo) {
      state = { ...state, decisions: state.decisions.map(q => q === d ? { ...d, reversible: false, ruling: { ...d.ruling, choice: 'restore', who: 'owner', because: REASONS.taken } } : q) };
    } else state = await api<DeskState>('take-back', { stamp: d.ruling.stamp });
    showNotice(words.restored);
  }, 'done');
}
function done(): HTMLElement {
  const decisions = state.decisions.filter(d => d.ruling.who === 'architect' && d.ruling.target !== 'priority');
  return h('section', {}, h('h2', { tabindex: '-1', 'data-key': 'done' }, titles.done), ...(decisions.length ? rows(decisions, d =>
    h('li', { class: 'decision' }, h('div', {}, h('span', { class: 'label' }, `${choices[d.ruling.choice]}${d.ruling.model ? ' · AI review' : ''}`), h('h3', {}, d.title), paragraph(toOwner(d.ruling.because), 'quiet')),
      d.reversible ? button(words.back, () => takeBack(d)) : null)) : [paragraph(words.noDone, 'quiet')]));
}

function biggestGap(): { n: number; from: Step; to: Step } | null {
  const counts = state.day.steps;
  let loss: ReturnType<typeof biggestGap> = null;
  for (let i = 1; i < WAY_IN.length; i++) {
    const from = WAY_IN[i - 1]!, to = WAY_IN[i]!, n = (counts[from] ?? 0) - (counts[to] ?? 0);
    if (n > (loss?.n ?? 0)) loss = { n, from, to };
  }
  return loss;
}
function activity(loss: ReturnType<typeof biggestGap>): HTMLElement {
  const { day } = state, max = Math.max(1, ...WAY_IN.map(step => day.steps[step] ?? 0));
  const list = h('div', { class: 'steps' }, ...WAY_IN.map(step => {
    const n = day.steps[step] ?? 0;
    return h('div', { class: 'step' }, h('span', {}, steps[step] ?? step),
      h('span', { class: 'track', 'aria-hidden': 'true' }, h('i', { style: `width:${(n / max) * 100}%` })), h('strong', {}, String(n)));
  }));
  return group(titles.activity, h('div', { class: 'activity' },
    h('div', {}, list, paragraph(loss ? dropWords(loss.from, loss.to, loss.n) : words.noVisits, 'drop')), townMap(day)));
}
function homes(): HTMLElement | null {
  if (!state.homes?.length) return null;
  return group('Reported lodges', ...rows(state.homes, home => {
    const decide = (show: boolean) => void act(async () => {
      state = await api<DeskState>('home', { id: home.id, rev: home.rev, show });
    }, 'homes');
    return h('li', { class: 'decision' }, h('div', {}, h('h3', {}, home.name), paragraph(String(home.reports) + ' reports', 'quiet'),
      h('details', {}, h('summary', {}, 'Floor plan'), ...home.floors.map(f => h('pre', {}, f.plan)))),
      h('div', { class: 'buttons' }, button('Show lodge', () => decide(true)), button('Keep hedge', () => decide(false))));
  }));
}
function lake(): HTMLElement | null {
  if (!state.lake.length) return null;
  const move = (id: string, show: boolean) => void act(async () => { state = demo ? { ...state, lake: state.lake.map(i => i.id === id ? { ...i, hidden: !show, reported: false } : i) } : await api<DeskState>('isle', { id, show }); }, 'lake');
  return h('section', {}, h('h2', { tabindex: '-1', 'data-key': 'lake' }, titles.lake), ...rows(state.lake, i => h('li', { class: 'decision' },
    h('div', {}, i.hidden || i.reported ? h('span', { class: 'label' }, i.reported ? words.isleReported : words.isleHidden) : null, h('h3', {}, i.name), paragraph(words.by(i.maker), 'quiet')),
    button(i.hidden ? words.putBack : words.offLake, () => move(i.id, i.hidden)))));
}
function together(): HTMLElement | null {
  const now = state.together, theme = themeCalled(now?.theme);
  if (!now || !theme) return null;
  const turn = (id: string) => void act(async () => { state = demo ? { ...state, together: { ...now, theme: id, have: 0, makers: 0, because: words.youPicked, owner: true } } : await api<DeskState>('together', { theme: id }); }, 'together');
  return h('section', {}, h('h2', { tabindex: '-1', 'data-key': 'together' }, titles.together), h('div', { class: 'deck-info paper' }, h('h3', {}, words.making(theme.name)), h('small', {}, words.tally(now.have, NEED, now.makers)), paragraph(now.because, 'quiet'),
    paragraph(state.switches.architect ? words.picksNext : words.paused, 'quiet'),
    h('details', {}, h('summary', {}, words.change), h('div', { class: 'buttons' }, ...THEMES.filter(t => t.id !== theme.id).map(t => button(t.name + (now.wanted[t.id] ? words.wantIt(now.wanted[t.id]!) : ''), () => turn(t.id)))))),
    now.finished.length ? h('div', { class: 'words' }, ...now.finished.map(f => h('span', { class: 'chip' }, `${themeCalled(f.theme)?.name ?? f.theme} · ${f.makers}`))) : null);
}
function wants(): HTMLElement {
  const { wishes } = state;
  return group(titles.wants, ...(wishes.length ? rows(wishes, w => h('li', { class: 'wish' }, h('h3', {}, w.text), h('small', {}, w.own ? words.onlyYou : words.paws(w.paws, w.priority)))) : [paragraph(words.noWishes, 'quiet')]),
    state.words.length ? h('div', { class: 'words', 'aria-label': 'Words the sketch missed' }, ...state.words.map(([w, n]) => h('span', { class: 'chip' }, `${w} · ${n}`))) : paragraph(words.noWords, 'quiet'));
}
function learned(loss: ReturnType<typeof biggestGap>): HTMLElement {
  const idea = loss && state.day.visits >= 30 && loss.n >= 5 ? suggestion(loss.to) : null;
  const before = state.historyBefore;
  const more = before ? button(words.older, () => void act(async () => {
    const history = await api<Pick<DeskState, 'decisions' | 'historyBefore'>>(`history?${new URLSearchParams({ before })}`);
    state = { ...state, ...history, decisions: [...state.decisions, ...history.decisions] };
  }, 'history'), 'signout', 'history') : null;
  return group(titles.learned, ...(state.decisions.length ? rows(state.decisions, d => h('li', {},
    h('h3', {}, d.title), paragraph(toOwner(d.ruling.because), 'quiet'),
    d.step ? h('p', { class: 'effect' }, steps[d.step] ?? d.step,
      d.result ? h('b', {}, `${d.result.before.rate}% → ${d.result.after.rate}%`) : h('small', {}, words.short),
      d.result ? h('small', {}, `Seven full days each side · ${d.result.before.visits} / ${d.result.after.visits} visits`) : null) : null)) : [paragraph(words.noChanges, 'quiet')]),
    more, idea ? h('div', { class: 'idea paper' }, paragraph(idea.title), h('a', { class: 'button', href: idea.link, target: '_blank', rel: 'noreferrer' }, words.draft)) : null);
}
function switches(): HTMLElement {
  const flick = (name: keyof TownSwitches) => h('button', {
    type: 'button', role: 'switch', class: 'switch', 'aria-checked': String(state.switches[name]), 'data-key': name,
    onclick: () => void act(async () => {
      const yes = !state.switches[name];
      state = demo ? { ...state, switches: { ...state.switches, [name]: yes } } : await api<DeskState>('switch', { key: name, yes });
    }, name),
  }, h('span', {}, switchLabels[name]), h('b', { 'aria-hidden': 'true' }, state.switches[name] ? 'On' : 'Off'));
  return group(titles.switches, h('div', { class: 'switches paper' }, flick('architect'), flick('doors'), flick('pulse'), flick('chat')),
    paragraph(CHAT.today(state.chat.written, state.chat.refused)),
    demo ? null : button(words.signOut, async () => { try { await api('sign-out', {}); signIn(); } catch (e) { showNotice((e as Error).message); } }, 'signout'));
}
function render(): void {
  const loss = biggestGap();
  const loop = [[state.day.visits, 'Visits today'], [state.day.steps['hung-wish'] ?? 0, 'Wishes today'], [state.waitingCount + state.reports.length + state.chat.cards.length, 'Waiting'], [state.standing, 'Standing']] as const;
  root.replaceChildren(paragraph(words.today(state.here, state.day.visits, state.day.returning), 'now'), deck(), ...[together()].filter(n => n !== null), done(), ...[lake(), homes()].filter(n => n !== null), activity(loss), wants(), learned(loss),
    group(titles.loop, h('div', { class: 'paper' }, h('ol', { class: 'loop' }, ...loop.map(([n, label]) => h('li', {}, h('b', {}, String(n)), h('small', {}, label)))), paragraph(words.loopBack, 'loop-return'))), switches());
  root.removeAttribute('aria-busy');
}

if (demo) {
  document.querySelector<HTMLElement>('#example')!.hidden = false;
  state = (await import('./example.ts')).exampleDesk();
  render();
} else {
  try { state = await api<DeskState>('state'); render(); }
  catch (error) { signIn((error as { setup?: boolean }).setup === true); }
}
