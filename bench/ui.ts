// The glass by itself, over a still evening. Every state has a name: node tools/shot.ts bench/ui --views menu,agent-none
//   ?scene=forest  the real forest bench behind it   ?scene=bright|night  flat worlds, to check contrast   ?text=200  bigger root text
import type { Compose, PanelData, PanelKind, Prompt, Tag, Ui, UiEvents } from '../src/ui/contract.ts';
import { createUi } from '../src/ui/ui.ts';
import { ICONS, icon } from '../src/ui/icons.ts';
import { PHRASES } from '../shared/protocol.ts';

const ask = new URLSearchParams(location.search), scene = ask.get('scene') ?? 'dusk';
// Phones lay a page out 980 wide unless they are told not to.
document.head.append(Object.assign(document.createElement('meta'), { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' }));
const canvas = document.getElementById('c') as HTMLCanvasElement;

/** A painted stand-in: enough dark, light and lamp to judge paper against. */
function paintScene(kind: string): void {
  const W = canvas.width = innerWidth, H = canvas.height = innerHeight, c = canvas.getContext('2d')!;
  const [top, low, hill, near, water] = kind === 'bright' ? ['#8fc4ec', '#fdf3dc', '#8fb27a', '#7fae45', '#9fd6d8'] : kind === 'night' ? ['#070a18', '#141a33', '#0b1020', '#0a1113', '#10203a'] : ['#33356f', '#e29a86', '#3a3f70', '#16302a', '#4a4d84'];
  const sky = c.createLinearGradient(0, 0, 0, H * 0.55);
  sky.addColorStop(0, top!); sky.addColorStop(1, low!);
  c.fillStyle = sky; c.fillRect(0, 0, W, H);
  const mound = (y: number, a: number, f: number, col: string) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 8) c.lineTo(x, H * y + Math.sin(x * f + a) * H * 0.04 + Math.sin(x * f * 2.7 + a) * H * 0.016); c.lineTo(W, H); c.fill(); };
  mound(0.5, 1, 0.006, hill!); mound(0.6, 4, 0.004, near!);
  c.fillStyle = water!; c.beginPath(); c.ellipse(W * 0.54, H * 0.72, W * 0.34, H * 0.1, 0, 0, 7); c.fill();
  c.fillStyle = '#241712'; c.beginPath(); c.moveTo(W * 0.5, H * 0.66); c.quadraticCurveTo(W * 0.57, H * 0.4, W * 0.52, H * 0.22); c.lineTo(W * 0.4, 0); c.lineTo(W * 0.74, 0); c.lineTo(W * 0.62, H * 0.22); c.quadraticCurveTo(W * 0.58, H * 0.4, W * 0.68, H * 0.66); c.fill();
  c.fillStyle = '#ffb84d'; for (const [x, y] of [[0.2, 0.55], [0.3, 0.62], [0.82, 0.52], [0.9, 0.64], [0.56, 0.3]] as const) { c.beginPath(); c.arc(W * x, H * y, 7, 0, 7); c.fill(); }
  c.fillStyle = '#3b2418'; c.beginPath(); c.ellipse(W * 0.47, H * 0.82, 46, 66, 0, 0, 7); c.ellipse(W * 0.47, H * 0.72, 38, 34, 0, 0, 7); c.fill();
}

/** Take the first screen from the page itself, so there is only ever one of it. */
async function borrowPage(): Promise<void> {
  const page = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html');
  document.head.append(page.querySelector('style')!, Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/style.css' }));
  document.documentElement.lang = 'en';
  document.body.append(document.importNode(page.getElementById('ui')!, true));
  await new Promise<void>((ok) => { const css = document.querySelector('link')!; css.onload = () => ok(); css.onerror = () => ok(); });
}

const heard: unknown[] = [];
const events = new Proxy({} as UiEvents, { get: (_, name) => (...args: unknown[]) => { heard.push([name, ...args]); if (name === 'open') ui.panel(args[0] as PanelKind, data); if (name === 'setting') { data = { ...data, settings: { ...data.settings, [args[0] as string]: args[1] } }; ui.data(data); } } });
let ui: Ui;

const plain: PanelData = {
  people: { count: 1, left: null, watching: false, rows: [] },
  agent: { state: 'none', meet: false, friends: false, alone: false, address: 'https://nearly.example', first: ['Come to Nearly and build something with me by the fire.', 'Look around in Nearly and tell me what you see.', 'Make a hat for Old Plonk in Nearly.'], bench: { kind: 'spot', spot: 'fire-side', where: 'by the fire', size: 1.6 } }, beads: [], settings: { sound: true, quietPond: false, steady: false, tapToHold: false, quality: 'high', bigText: false },
  me: { name: 'Soggy Kettle', coat: { fur: 0, scarf: '#3c4a86', hat: null }, keyLink: 'https://example.test/#key=not-a-real-key', friendLink: 'https://example.test/?room=moss-kettle', friends: false },
  isle: { islands: [], removed: null, selected: null, here: null, fresh: false, exists: false, name: '', door: 'me', repo: null, json: null }, isles: [], news: [], wishes: [], phrases: PHRASES, company: 'Just you right now',
};
const full: PanelData = {
  ...plain,
  agent: { ...plain.agent, state: 'here', name: 'Moth', left: 6720, hue: 40, friends: true, listens: true, waiting: 2 },
  beads: [
    { id: 'low', label: 'Low notes', why: 'You thinned the middle of three logs in a row.', strength: 0.9 },
    { id: 'high', label: 'Heights', why: 'You climbed the dam twice and jumped both times.', strength: 0.6 },
    { id: 'frog', label: 'Frogs', why: 'You typed frog. Once, but with feeling.', strength: 0.2 },
  ],
  me: { ...plain.me, friends: true }, isle: { islands: [], removed: null, selected: null, here: null, fresh: false, exists: true, name: 'Upside-down rain', door: 'link', repo: null, json: '{}' },
  isles: [
    { id: 'a', name: 'Slow lanterns', by: 'p1', maker: 'Drowsy Heron', hue: 38, seed: 1, what: 'A crescent of willows with lanterns drifting sideways.', door: 'open' },
    { id: 'b', name: 'The quiet spire', by: 'p2', maker: 'Mossy Trout', hue: 200, seed: 2, what: 'One tall hill, pines, very little gravity.', repo: 'mossy-trout/spire', door: 'open' },
  ],
  news: [{ kind: 'answered', at: 3, text: 'Drowsy Heron put a log across from yours. They sound together now.' }, { kind: 'thrown', at: 2, text: 'Plonk wore your teapot into the bell.' }],
  wishes: [{ id: '1', spot: null, text: 'a bench that tips when you both sit down', by: 'me', at: 2, state: 'built', note: 'It tips to the left. The right one had a frog in it.' }, { id: '2', spot: null, text: 'a very small post office', by: 'me', at: 3, state: 'waiting' }, { id: '3', spot: null, text: 'fog you can eat', by: 'me', at: 1, state: 'not-this-time', note: 'Nobody could agree what it tastes of.' }],
  company: 'Two of you, and one agent',
};
let data = plain;
const agent = (a: Partial<PanelData['agent']>): PanelData => ({ ...plain, agent: { ...plain.agent, ...a } });
const invitation = 'Join me in the Beaververse as my small flying light. This is a pretend invitation from the bench.';

const crowd = (): Tag[] => {
  const W = innerWidth, H = innerHeight;
  return [
    { id: 'ana', x: W * 0.24, y: H * 0.5, near: 0.8, name: 'Drowsy Heron', kind: 'person', says: 'Slap when I land' },
    { id: 'plonk', x: W * 0.52, y: H * 0.47, near: 0.7, name: 'Old Plonk', kind: 'town' },
    { id: 'moth', x: W * 0.68, y: H * 0.36, near: 0.9, name: 'Moth, Ana’s agent', kind: 'companion', live: true },
    { id: 'fly', x: W * 0.4, y: H * 0.7, near: 1, name: 'Your light', kind: 'companion', live: false, mine: true },
    { id: 'me', x: W * 0.47, y: H * 0.62, near: 0.95, name: '', kind: 'person', live: true, mine: true, says: 'Again!' },
    { id: 'far', x: W * 0.86, y: H * 0.42, near: 0.25, name: 'Mossy Trout', kind: 'person' },
    { id: 'off', x: W * 1.3, y: H * 0.5, near: 0.6, name: 'Rusty Spoon', kind: 'person', says: 'Look at this' },
  ];
};
const tied = (x: number, y: number, more: Partial<Prompt> = {}): Prompt => ({ key: 'gap', text: 'That one sounds with yours. You can’t fill it.', choices: [{ id: 'send', label: 'Send it to a friend' }, { id: 'leave', label: 'Leave it for someone' }, { id: 'no', label: 'Not now', quiet: true }], at: { x: innerWidth * x, y: innerHeight * y }, ...more });
const compose = (more: Partial<Compose> = {}): Compose => ({ kind: 'thing', title: 'What should turn in the creek?', ghosts: ['a wheel that rings a cup each time round', 'an otter asleep on a paddle', 'nine spoons on a string'], more: (t) => (/wheel$/.test(t) ? ' that rings a cup each time round' : null), ...more });

const type = (text: string) => { const b = document.querySelector<HTMLTextAreaElement>('.compose textarea, .sheet textarea')!; b.focus(); b.value = text; b.setSelectionRange(text.length, text.length); b.dispatchEvent(new Event('input')); };
/** A pretend phone keyboard, told to the page the way a real one is. */
const keyboard = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, width: innerWidth, scale: 1 });
if (ask.has('kb') || matchMedia('(pointer: coarse)').matches) Object.defineProperty(window, 'visualViewport', { value: keyboard, configurable: true });
const slab = Object.assign(document.createElement('div'), { style: 'position:fixed;inset:auto 0 0;background:#c9ccd2;z-index:99;display:none' });
const keys = (open: boolean) => { const kb = open ? Math.round(innerHeight * (innerHeight < 500 ? 0.52 : 0.38)) : 0; slab.style.cssText = `position:fixed;left:0;right:0;bottom:0;background:#c9ccd2;z-index:99;height:${kb}px`; keyboard.height = innerHeight - kb; keyboard.dispatchEvent(new Event('resize')); };
const panel = (kind: PanelKind, d: PanelData = plain) => () => { play(); data = d; ui.panel(kind, d); };
const play = () => { ui.hud(true); ui.button({ label: 'Slap', icon: 'tail', charge: 0 }); };

const views: Record<string, () => void> = {
  play: () => { play(); ui.tags(crowd()); },
  charge: () => { play(); ui.button({ label: 'Slap', icon: 'tail', charge: 0.7, small: 'let go' }); document.getElementById('ui')!.classList.add('held'); },
  worded: () => { play(); ui.button({ label: 'That’s it', icon: 'none' }); ui.line('It hums lower every time you thin the middle.', 99); },
  prompt: () => { play(); ui.prompt(tied(0.3, 0.55)); },
  'prompt-right': () => { play(); ui.prompt(tied(0.8, 0.4, { key: 'spot', text: 'Something the creek could turn.', small: 'Nothing here yet.', choices: [{ id: 'make', label: 'Make it' }, { id: 'ask', label: 'Ask my light' }] })); },
  'prompt-many': () => { play(); ui.prompt(tied(0.7, 0.5, { key: 'thing', text: 'The bell with a beard. Would you like to change it?', small: '3 makers so far.', choices: [{ id: 'a', label: 'Poke it' }, { id: 'b', label: 'How does this work?' }, { id: 'c', label: 'Change it' }, { id: 'd', label: 'Take a copy home', quiet: true }, { id: 'e', label: 'This should not be here', quiet: true }] })); },
  'prompt-low': () => { play(); ui.prompt({ key: 'hat', text: 'Plonk would like a new hat.', small: 'He lost the last one to the bell.', choices: [{ id: 'make', label: 'Make him one' }, { id: 'lend', label: 'Lend him mine' }], at: null }); },
  line: () => { play(); ui.line('Log 27. Yours. Every wave anyone makes will ring it.', 99); },
  ghost: () => { play(); ui.ghost('swim across and beat your own wave?'); },
  both: () => { play(); ui.line('Kept. It’s yours, and it stays.', 99); ui.ghost('try the low one next to it?'); },
  compose: () => { play(); ui.compose(compose()); },
  typing: () => { play(); ui.compose(compose()); type('a crooked wheel'); },
  long: () => { play(); ui.compose(compose()); type('a very long and rather particular description of a thing that has a wheel'); },
  sketched: () => { play(); ui.compose(compose()); type('a crooked wheel that rings a cup'); document.querySelector<HTMLTextAreaElement>('.compose textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); ui.compose(compose({ note: 'A quick sketch from parts. It did not understand: crooked.', choices: [{ id: 'keep', label: 'Keep it' }, { id: 'another', label: 'Another like this' }, { id: 'bigger', label: 'Bigger', quiet: true }, { id: 'wonkier', label: 'Wonkier', quiet: true }, { id: 'glow', label: 'Make it glow', quiet: true }, { id: 'ask', label: 'Ask my agent' }, { id: 'night', label: 'Leave the words for tonight', quiet: true }, { id: 'drop', label: 'Put it back', quiet: true }] })); },
  'said-over': () => { play(); ui.compose(compose()); ui.line('Your agent is thinking about it.', 99); },
  'said-sheet': () => { panel('isle', full)(); ui.line('There is no beaververse.json in that repository.', 99); },
  keyboard: () => { play(); ui.compose(compose()); type('a crooked wheel'); keys(true); },
  menu: panel('menu'), 'menu-full': panel('menu', full),
  'agent-none': panel('agent'),
  'agent-invited': panel('agent', agent({ state: 'invited', code: 'MOSKET', invitation })),
  'agent-knocking': panel('agent', agent({ state: 'knocking', door: { name: 'Moth', match: 'soggy lantern' } })),
  'agent-here': panel('agent', full),
  'agent-quiet': panel('agent', agent({ state: 'quiet', name: 'Claude', ai: 'claude' })),
  'isle-none': panel('isle'), 'isle-have': panel('isle', full), 'isle-linked': panel('isle', { ...full, isle: { ...full.isle, repo: 'soggy-kettle/rain', door: 'open' } }),
  'lake-empty': panel('lake'), lake: panel('lake', full),
  'beads-empty': panel('beads'), beads: panel('beads', full),
  me: panel('me'), say: panel('say'), 'say-friends': panel('say', full),
  'wishes-empty': panel('wishes'), wishes: panel('wishes', full), 'news-empty': panel('news'), news: panel('news', full),
  settings: panel('settings', { ...plain, settings: { ...plain.settings, quietPond: true } }), about: panel('about'),
  lens: () => { play(); ui.lens(0.72); }, 'lens-late': () => { play(); ui.lens(0.3); }, veil: () => { play(); ui.veil(0.8); ui.line('Rowing. It is not far.', 99); }, mist: () => { play(); ui.veil(0.85, 'mist'); ui.line('Rowing. It is not far.', 99); },
  'lens-1': () => { play(); ui.lens(0.95); }, 'lens-2': () => { play(); ui.lens(0.55); }, 'lens-3': () => { play(); ui.lens(0.15); },
  stick: () => { play(); const t = document.querySelector('.thumb')!; const o = { pointerId: 1, bubbles: true, pointerType: 'touch' }; t.setPointerCapture = () => {}; t.dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: 90, clientY: innerHeight - 130 })); t.dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: 118, clientY: innerHeight - 160 })); },
  icons: () => { const box = document.createElement('div'); box.id = 'icons'; box.style.cssText = 'position:fixed;inset:0;background:#ecdab4;color:#24150e;display:grid;grid-template-columns:repeat(auto-fill,120px);gap:14px;padding:20px;z-index:200;font:12px sans-serif'; for (const n of ICONS) { const d = document.createElement('div'); d.append(icon(n, 72), icon(n, 22), n); box.append(d); } document.body.append(box); },
};

/** ?door shows the first screen exactly as index.html draws it, with its own few lines of script and nothing of ours. */
const door: Record<string, () => void> = {
  door: () => {},
  held: () => { document.getElementById('grip')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); },
  nearly: () => { const g = document.getElementById('grip')!; g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); g.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); },
};

const reset = () => {
  document.getElementById('icons')?.remove();
  document.querySelector('.thumb')?.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }));
  document.getElementById('ui')!.classList.remove('held');
  keys(false);
  ui.panel(null); ui.compose(null); ui.prompt(null); ui.ghost(null); ui.line(''); ui.tags([]); ui.lens(0); ui.veil(0);
};
const go = (name: string) => {
  const show = (ask.has('door') ? door : views)[name];
  if (!show) throw new Error(`No view called ${name}`);
  if (!ask.has('door')) reset();
  show();
  // The game calls these every frame, so they have to settle under that.
  for (let i = 0; i < 40; i++) if (name === 'play') ui.tags(crowd());
};
const stats = () => ({ size: [innerWidth, innerHeight], nodes: document.querySelectorAll('#ui *').length, heard: heard.splice(0).length });
Object.assign(window, { bench: { ready: false, views: ask.has('door') ? door : views, go, stats, heard, get ui() { return ui; } } });
const bench = (window as unknown as { bench: { ready: boolean } }).bench;

if (scene === 'forest') {
  // That page thinks it owns the window. Let it, until it has drawn, without the camera hearing that it is ready.
  const mine = bench;
  let forest: { go(v: string, hour?: number): void; stage: { gl: { setAnimationLoop(f: null): void } } } | null = null, drawn = false;
  const stand = { go: (v: string) => forest!.go(v), get ready() { return false; }, set ready(v: boolean) { drawn = v; } };
  Object.defineProperty(window, 'bench', { configurable: true, get: () => stand, set: (v) => { forest = v; } });
  await import('./forest.ts');
  while (!drawn) await new Promise((ok) => setTimeout(ok, 100));
  forest!.go('dusk', 0.5);
  await new Promise((ok) => setTimeout(ok, 1500));
  forest!.stage.gl.setAnimationLoop(null);
  Object.defineProperty(window, 'bench', { configurable: true, writable: true, value: mine });
} else paintScene(scene);
await borrowPage();
document.body.append(slab);
if (ask.get('text')) document.documentElement.style.fontSize = `${ask.get('text')}%`;
if (ask.has('door')) {
  canvas.style.visibility = 'hidden';
  const page = await (await fetch('/index.html')).text(), own = document.createElement('script');
  own.textContent = /<script>([\s\S]*?)<\/script>/.exec(page)![1]!;
  document.body.append(own);
  bench.ready = true;
} else {
  ui = createUi(document.getElementById('ui')!, events);
  go(ask.get('show') ?? 'play');
  await new Promise((ok) => setTimeout(ok, 300));
  bench.ready = true;
}
