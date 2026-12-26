// The glass over the world. Paper for people and words, wood for things you press, indigo cloth for what is yours alone.
import type { CreateUi, PanelData, PanelKind, Ui } from './contract.ts';
import { Composer, followKeyboard } from './compose.ts';
import { cut, stockroom } from './cut.ts';
import { h } from './dom.ts';
import { Glass } from './glass.ts';
import { Grip } from './grip.ts';
import { icon } from './icons.ts';
import { Notes } from './notes.ts';
import { Panels } from './panels.ts';
import { Stick } from './stick.ts';
import { Tags } from './tags.ts';
import type { Bounds } from './tags.ts';
import { elsewhere } from '../net/town.ts';
import { CONTROLS, ELSEWHERE, HUD, PANEL, PEOPLE } from './words.ts';
import { BRING } from './agent-words.ts';

export const createUi: CreateUi = (root, on) => {
  const glass = new Glass(), tags = new Tags(), stick = new Stick(), notes = new Notes(on), composer = new Composer(on), panels = new Panels(on);
  const dot = h('i', { class: 'dot', hidden: true });
  const peg = (name: 'pack' | 'speech' | 'isle', label: string, kind: PanelKind) => cut(h('button', { type: 'button', class: `peg round-peg ${kind}`, 'aria-label': label, title: label, onclick: (e: MouseEvent) => { panels.ask(kind); if (e.detail) (e.currentTarget as HTMLElement).blur(); } }, icon(name, 24)), 'board', { bite: 9, seed: kind.length });
  const menu = peg('pack', HUD.menu, 'menu'), say = peg('speech', HUD.say, 'say');
  menu.append(dot);
  const count = h('span', {}, PEOPLE.peg(null));
  const people = cut(h('button', { type: 'button', class: 'peg people-peg', onclick: () => panels.ask('people') }, icon('friend', 22), count), 'board', { bite: 9 });
  const wave = cut(h('button', { type: 'button', class: 'peg round-peg wave-peg', 'aria-label': PEOPLE.wave, title: PEOPLE.waveKey, onclick: () => on.meet('wave') }, icon('paw', 22)), 'board');
  const cards = h('div', { class: 'meet-cards', hidden: true, 'aria-label': PEOPLE.card },
    ...Array.from({ length: 10 }, (_, i) => h('button', { type: 'button', class: 'slip', onclick: () => on.meet('card', String(i + 1)) }, String(i + 1))));
  const map = peg('isle', PANEL.map, 'map'); map.hidden = true;
  const snap = cut(h('button', { type: 'button', class: 'peg round-peg snap-peg', 'aria-label': HUD.picture, title: HUD.pictureKey, onclick: (e: MouseEvent) => { on.photo(); if (e.detail) (e.currentTarget as HTMLElement).blur(); } }, icon('camera', 22)), 'board');
  const pegs = h('nav', { class: 'pegs late', hidden: true }, map, people, wave, say, snap, menu);
  // A lantern in the other corner. It says that an AI can come along, and later how things stand with it.
  const told = h('span'), lamp = cut(h('button', { type: 'button', class: 'lamp-peg late', hidden: true, onclick: (e: MouseEvent) => { if (asks && seen) on.agent('see'); else panels.ask('agent'); if (e.detail) (e.currentTarget as HTMLElement).blur(); } }, h('i', { class: 'lantern' }), told), 'cloth', { bite: 9, seed: 5 });
  let asks = false, seen = false;
  const shade = h('div', { class: 'shade late', hidden: true, onpointerdown: () => panels.close() });
  const markers = Array.from({ length: 3 }, () => h('span', { class: 'meet-marker', hidden: true }));
  const inset = h('i', { class: 'inset' });

  root.prepend(stockroom(), glass.el, tags.el, stick.el);
  const grip = new Grip(root, on);
  const jump = h('button', { type: 'button', class: 'jump late', 'aria-label': CONTROLS.jump }, icon('hop', 30), h('span', { class: 'now' }), h('kbd', { class: 'keys' }, 'Space'));
  let jumpNow: string | null = null;
  jump.addEventListener('pointerdown', e => { jump.setPointerCapture(e.pointerId); on.jump(); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) jump.addEventListener(type, () => on.jumpRelease());
  jump.addEventListener('click', e => { if (!e.detail) { on.jump(); on.jumpRelease(); } });
  const light = h('button', { type: 'button', class: 'light-target', hidden: true }, h('span'), h('kbd', { class: 'keys' }, 'Q'));
  let lightNear = false, lightDown: {x:number;y:number} | null = null;
  light.addEventListener('pointerenter', () => { lightNear = true; });
  light.addEventListener('pointerleave', () => { lightNear = false; });
  light.addEventListener('pointerdown', e => { lightDown = {x:e.clientX,y:e.clientY}; light.setPointerCapture(e.pointerId); });
  light.addEventListener('pointermove', e => { if(lightDown && Math.hypot(e.clientX-lightDown.x,e.clientY-lightDown.y)>6) lightDown=null; });
  light.addEventListener('pointerup', () => { if(lightDown) on.light(); lightDown=null; });
  light.addEventListener('pointercancel', () => { lightDown=null; });
  light.addEventListener('click', e => { if(!e.detail) on.light(); });
  root.append(jump, light, cards, ...markers);
  root.append(panels.chat.latest, panels.chat.heard, tags.heard, notes.pinned, notes.low, pegs, lamp, shade, composer.el, panels.el, inset);
  const host = elsewhere();
  if (host) root.append(h('p', { class: 'elsewhere', role: 'status' }, ELSEWHERE(host)));
  followKeyboard(root);

  /* ---------- Where things may stand ---------- */
  let area: Bounds = { l: 0, t: 0, r: 0, b: 0 }, keep: Bounds[] = [];
  const measure = () => {
    const s = getComputedStyle(inset), px = (v: string) => parseFloat(v) || 0;
    area = { l: 10 + px(s.paddingLeft), t: 10 + px(s.paddingTop), r: innerWidth - 10 - px(s.paddingRight), b: innerHeight - 10 - px(s.paddingBottom) };
    keep = [pegs, lamp, grip.el, jump, panels.chat.latest, root.querySelector<HTMLElement>('.home-row')].filter((e) => e !== null).filter((e) => !e.hidden && e.offsetParent !== null).map((e) => { const b = e.getBoundingClientRect(); return { l: b.left - 8, t: b.top - 8, r: b.right + 8, b: b.bottom + 8 }; });
  };
  const resized = new ResizeObserver(measure);
  resized.observe(root); resized.observe(pegs); resized.observe(lamp); resized.observe(grip.el); resized.observe(panels.chat.latest);
  // Lines still have to be readable while you type, so they stand on top of the composer.
  new ResizeObserver(() => root.style.setProperty('--over', composer.el.offsetHeight ? `${composer.el.offsetHeight + 34}px` : '0px')).observe(composer.el);

  /* ---------- Fingers or keys ---------- */
  const hand = (kind: 'touch' | 'keys') => { if (root.dataset.hand !== kind) root.dataset.hand = kind; };
  hand(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys');
  addEventListener('pointerdown', (e) => hand(e.pointerType === 'touch' ? 'touch' : 'keys'), true);
  root.addEventListener('contextmenu', (e) => { if (!(e.target as Element).closest('textarea, input, code, a')) e.preventDefault(); });

  /* ---------- Keys. One that is used here goes no further. ---------- */
  let news = 0, playing = false;
  const typing = () => { const a = document.activeElement; return a instanceof HTMLTextAreaElement || a instanceof HTMLInputElement; };
  const busy = () => composer.kind !== null || panels.kind !== null || typing();
  const used = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); };
  // While you are busy getting somewhere, the pegs keep out of the way.
  let still = 0;
  const onTheMove = () => { root.classList.add('moving'); clearTimeout(still); still = window.setTimeout(() => root.classList.remove('moving'), 1800); };
  stick.el.addEventListener('pointermove', onTheMove);
  addEventListener('keydown', (e) => {
    if (/^(Key[WASD]|Arrow)/.test(e.code) && !busy()) onTheMove();
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.key === 'Escape') {
      if (panels.kind) { used(e); panels.close(); }
      else if (composer.kind) { used(e); composer.close(); }
      else if (notes.prompting) { used(e); notes.dismiss(); }
      else if (notes.ghostText) { used(e); notes.take(false); }
      return;
    }
    if(e.code === 'Space' && !busy() && !grip.atDoor) { used(e); if(!e.repeat) on.jump(); return; }
    const at = document.activeElement, press = e.key === ' ' || e.key === 'Enter' || (grip.atDoor && e.code === 'KeyE');
    if (press && !busy() && grip.atDoor && at !== root.querySelector('#quiet')) { used(e); if (!e.repeat) grip.press(); return; }
    // A focused button keeps its own Space and Enter, so the beaver does not slap as well.
    if (press && at instanceof HTMLElement && at.closest('button, a') && root.contains(at)) { e.stopImmediatePropagation(); return; }
    if (busy()) return;
    if (e.key === 'Enter' && playing && panels.chat.live && !e.repeat && (at === document.body || at === null || at instanceof HTMLCanvasElement)) { used(e); panels.ask('say'); return; }
    if (e.key === 'Tab' && !e.shiftKey && notes.ghostText && (at === document.body || at === null || at instanceof HTMLCanvasElement)) { used(e); notes.take(true); return; }
    if ((e.code === 'KeyM' || e.code === 'KeyJ') && playing && !e.repeat) { used(e); panels.ask(e.code === 'KeyM' ? 'map' : 'journal'); return; }
    if (e.code === 'KeyP' && playing && !e.repeat) { used(e); on.photo(); return; }
    if (e.code === 'KeyV' && playing && !e.repeat) { used(e); on.meet('wave'); return; }
    if (!cards.hidden && /^Digit[0-9]$/.test(e.code) && !e.repeat) { used(e); on.meet('card', String(Number(e.code[5]) || 10)); return; }
    if (e.code === 'KeyE' && !e.repeat) { used(e); on.use(); return; }
    const n = e.code === 'KeyE' ? 0 : /^Digit[1-9]$/.test(e.code) ? Number(e.code[5]) - 1 : -1;
    if (n >= 0 && !e.repeat && notes.pick(n)) used(e);
  }, true);
  addEventListener('keyup', (e) => {
    if(e.code === 'Space' && !grip.atDoor) { used(e); on.jumpRelease(); return; }
    if ((e.key !== ' ' && e.key !== 'Enter') || !root.classList.contains('held') || (document.activeElement !== grip.el && !grip.atDoor)) return;
    used(e);
    grip.release();
  }, true);
  // Typed letters are for the line, not for the beaver's feet.
  root.addEventListener('keydown', (e) => { if (busy()) e.stopPropagation(); });

  panels.changed = (kind) => {
    shade.hidden = !kind;
    pegs.inert = lamp.inert = !!kind;
    root.classList.toggle('reading', !!kind);
    if (kind) stick.drop();
    if (kind === 'news' && panels.data) { news = panels.data.news.length; dot.hidden = true; }
  };

  const take = (data: PanelData) => {
    panels.data = data;
    count.textContent = PEOPLE.peg(data.people.count); people.setAttribute('aria-label', PEOPLE.count(data.people.count)); people.title = PANEL.people;
    document.documentElement.classList.toggle('big-text', data.settings.bigText);
    const { agent } = data, here = agent.state === 'here' || agent.state === 'quiet', name = agent.name ?? '';
    asks = !!agent.waiting && !agent.door; seen = here;
    const mood = agent.door ? (agent.door.match ? 'door' : 'coming') : asks ? 'ideas' : here ? agent.state : agent.code ? 'waiting' : 'none';
    lamp.dataset.mood = mood;
    lamp.style.setProperty('--hue', String(agent.hue ?? 40));
    told.textContent = agent.door ? (agent.door.match ? BRING.peg.door : BRING.peg.coming)(agent.door.name) : asks ? BRING.peg.ideas(agent.waiting!) : here ? name : BRING.peg.none;
    lamp.setAttribute('aria-label', here && !asks && !agent.door ? BRING.peg.here(name) : told.textContent);
    const waiting = data.news.length > news;
    dot.hidden = !waiting;
    menu.setAttribute('aria-label', waiting ? `${HUD.menu}. ${HUD.news}` : HUD.menu);
  };

  const ui: Ui = {
    chat: panels.chat,
    sheet(kind, draw) { panels.later[kind] = draw; panels.redraw(); },
    redraw() { panels.redraw(); },
    outside(yes) { if (map.hidden === !yes) return; map.hidden = !yes; root.classList.toggle('outside', yes); measure(); },
    bring: panels.bring,
    jump(label) { if (label === jumpNow) return; jumpNow = label; jump.classList.toggle('says', !!label); jump.setAttribute('aria-label', label ?? CONTROLS.jump); jump.querySelector('.now')!.textContent = label ?? ''; },
    cards(show) { cards.hidden = !show; },
    markers(list) { markers.forEach((tag, i) => { const m = list[i]; tag.hidden = !m || !playing || busy(); if (m) { tag.textContent = m.label; tag.style.left = `${m.x}px`; tag.style.top = `${m.y}px`; } }); },
    lightTarget(at, name) { light.hidden = !at || !playing || busy(); if(at) { light.style.transform = `translate(${at.x}px,${at.y}px) translate(-50%,-50%)`; light.setAttribute('aria-label', name); light.querySelector('span')!.textContent = name; } },
    get lightNear() { return lightNear; },
    button(look) {
      const was = grip.el.hidden;
      grip.look(look);
      if (look?.icon === 'bite') stick.drop();
      root.classList.toggle('chewing', look?.icon === 'bite');
      root.classList.toggle('carrying', look?.icon === 'drop');
      if (was !== grip.el.hidden) requestAnimationFrame(measure);

    },
    prompt: (p) => notes.prompt(p, area, keep),
    ghost: (text) => notes.ghost(text),
    line: (text, seconds) => notes.line(text, seconds),
    tags(list) { if (playing) tags.show(list, area, keep); },
    compose(c) { composer.show(c); if (c) stick.drop(); root.classList.toggle('composing', c !== null); },
    panel(kind, data) { if (data) take(data); panels.show(kind); },
    data(data) { take(data); panels.refresh(); },
    lens: (wet) => glass.lens(wet),
    veil: (amount, tone) => glass.veil(amount, tone),
    stick,
    get busy() { return busy(); },
    still(on) { root.classList.toggle('still', on); if (on) stick.drop(); },
    hud(show) {
      playing = show;
      jump.hidden = !show;
      if (!show) light.hidden = true;
      if (show) grip.leaveDoor();
      pegs.hidden = lamp.hidden = !show;
      root.classList.toggle('hud', show);
      if (!show) { tags.show([], area, keep); stick.drop(); }
      // Everything has just moved. Ask where to once the page has laid it out by itself.
      requestAnimationFrame(measure);

    },
  };
  measure();
  return ui;
};
