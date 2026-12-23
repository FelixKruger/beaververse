// Reads what any chat AI wrote and makes a Thing of it, if there is one in there. Fences, chatter, wrong quotes, missing commas and an answer
// that was cut off half way are all forgiven. What was changed is said, never hidden. Nothing in the text is followed: it is only read.
import { boxOf, glowBudget, looseParts, problems } from './gates.ts';
import { SCALE } from './log.ts';
import type { Spot } from './plan.ts';
import { DOES, HEARS, LIMITS, SHAPES, STUFF, readThing } from './thing.ts';
import type { Does, Hears, Part, Shape, Stuff, Thing, ThingKind } from './thing.ts';
import { readLine } from './words.ts';

export type Fix = 'ground' | 'hook' | 'smaller' | 'bigger' | 'middle' | 'fewer' | 'dimmer' | 'joined' | 'shapes' | 'notes' | 'cut-off' | 'name';
export type Answer = { ok: true; thing: Thing; did: Fix[]; /** What is still wrong, in words the maker can act on. */ why: string[] } | { ok: false; why: 'empty' | 'none' | 'broken'; say: string };

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);

// ---------------------------------------------------------------- reading JSON the way people paste it

const QUOTES: Record<string, string> = { '"': '"', '“': '”', '”': '”', '„': '“', "'": "'", '‘': '’', '’': '’', '`': '`' };
/** One value from a place in the text. It never throws: what it cannot read ends there, and `whole` says so. */
function loose(text: string, from: number): { value: unknown; end: number; whole: boolean } {
  let at = from, whole = true, depth = 0;
  const skip = () => {
    for (;;) {
      while (at < text.length && /[\s\u00a0\ufeff]/.test(text[at]!)) at++;
      if (text.startsWith('//', at)) { while (at < text.length && text[at] !== '\n') at++; continue; }
      if (text.startsWith('/*', at)) { const end = text.indexOf('*/', at + 2); at = end < 0 ? text.length : end + 2; continue; }
      return;
    }
  };
  const string = (): string => {
    const open = text[at++]!, close = QUOTES[open]!;
    let out = '';
    while (at < text.length) {
      const c = text[at++]!;
      if (c === '\\') { const n = text[at++] ?? ''; out += n === 'n' || n === 't' ? ' ' : n === 'u' ? String.fromCharCode(parseInt(text.slice(at, (at += 4)), 16) || 32) : n; continue; }
      if (c === close || (open !== "'" && open !== '`' && c === '"') || ((open === '“' || open === '"') && c === '”')) return out;
      out += c;
    }
    whole = false;
    return out;
  };
  const value = (): unknown => {
    skip();
    if (at >= text.length || ++depth > 40) { whole = false; return undefined; }
    try {
      const c = text[at]!;
      if (c === '{') {
        at++;
        const out: Fields = {};
        for (;;) {
          skip();
          if (at >= text.length) { whole = false; return out; }
          if (text[at] === '}') { at++; return out; }
          if (text[at] === ',') { at++; continue; }
          const key = text[at]! in QUOTES ? string() : /^[\w$-]+/.exec(text.slice(at, at + 60))?.[0] ?? null;
          if (key === null) { whole = false; return out; }
          if (!(text[at - 1]! in QUOTES)) at += key.length;
          skip();
          if (text[at] === ':' || text[at] === '=') at++; else if (at >= text.length) { whole = false; return out; }
          const v = value();
          if (v === undefined && !whole) return out;
          if (key !== '__proto__') out[key] = v;
        }
      }
      if (c === '[' || c === '(') {
        at++;
        const out: unknown[] = [];
        for (;;) {
          skip();
          if (at >= text.length) { whole = false; return out; }
          if (text[at] === ']' || text[at] === ')') { at++; return out; }
          if (text[at] === ',') { at++; continue; }
          const was = at, v = value();
          // Three dots, or a word that stands for "and so on".
          if (v === undefined) { if (!whole) return out; if (at === was) at++; continue; }
          out.push(v);
        }
      }
      if (c in QUOTES) return string();
      const word = /^[+-]?(?:\d[\d_]*\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(text.slice(at, at + 40))?.[0];
      if (word) { at += word.length; if (/[a-z°]/i.test(text[at] ?? '')) at += /^[a-z°]+/i.exec(text.slice(at, at + 12))![0].length; return Number(word.replace(/_/g, '')); }
      const name = /^[A-Za-z_]+/.exec(text.slice(at, at + 40))?.[0];
      if (name) { at += name.length; return /^true$/i.test(name) ? true : /^false$/i.test(name) ? false : /^(?:null|none|undefined|nan)$/i.test(name) ? null : name; }
      return undefined;
    } finally { depth--; }
  };
  const v = value();
  return { value: v, end: Math.max(at, from + 1), whole };
}

/** Everything in a text that could be data, outermost first. */
function finds(text: string): { value: unknown; whole: boolean }[] {
  const out: { value: unknown; whole: boolean }[] = [];
  for (let at = 0; at < text.length && out.length < 40;) {
    const open = text.slice(at).search(/[{[]/);
    if (open < 0) break;
    const r = loose(text, at + open);
    if (isObject(r.value) || Array.isArray(r.value)) out.push(r);
    // Chatter may have a bracket of its own. Then what comes after it is looked at again from the inside.
    at = goodness(r.value) ? r.end : at + open + 1;
  }
  return out;
}

// ---------------------------------------------------------------- what they meant

const get = (o: Fields, names: readonly string[]): unknown => { for (const n of names) if (o[n] !== undefined && o[n] !== null) return o[n]; const low = new Map(Object.keys(o).map((k) => [k.toLowerCase(), k])); for (const n of names) { const k = low.get(n); if (k !== undefined && o[k] !== null) return o[k]; } return undefined; };
const PARTS = ['parts', 'pieces', 'shapes', 'components', 'elements', 'objects', 'items'], SHAPE = ['s', 'shape', 'type', 'kind', 'geometry', 'primitive'], AT = ['p', 'position', 'pos', 'center', 'centre', 'at', 'location', 'origin'], SIZE = ['z', 'size', 'scale', 'dimensions', 'dims', 'dimension'];
const isPart = (v: unknown): v is Fields => isObject(v) && get(v, SHAPE) !== undefined && (get(v, AT) !== undefined || get(v, SIZE) !== undefined);
const partsOf = (v: unknown): Fields[] | null => { const list = Array.isArray(v) ? v : isObject(v) ? get(v, PARTS) : null; if (!Array.isArray(list)) return null; const good = list.filter(isPart); return good.length ? good : null; };
/** How many usable pieces are in it, here or one or two levels down. */
function goodness(v: unknown, deep = 0): number { const own = partsOf(v)?.length ?? 0; if (own || deep > 2) return own; return Math.max(0, ...(Array.isArray(v) ? v : isObject(v) ? Object.values(v) : []).slice(0, 60).map((q) => (typeof q === 'object' ? goodness(q, deep + 1) : 0))); }
function holder(v: unknown, deep = 0): unknown { if (partsOf(v) || deep > 2) return v; const inside = (Array.isArray(v) ? v : isObject(v) ? Object.values(v) : []).slice(0, 60).filter((q) => typeof q === 'object' && goodness(q, deep + 1)); return inside.length ? holder(inside.sort((a, b) => goodness(b) - goodness(a))[0], deep + 1) : v; }

const SAME_SHAPE: Record<string, Shape> = {
  sphere: 'ball', orb: 'ball', circle: 'ball', dome: 'ball', ellipsoid: 'egg', oval: 'egg', cube: 'block', box: 'block', cuboid: 'block', plank: 'block', slab: 'block', board: 'block', rectangle: 'block', brick: 'block', plane: 'block', prism: 'wedge', ramp: 'wedge', roof: 'cone', pyramid: 'cone', spike: 'cone',
  cylinder: 'rod', stick: 'rod', pole: 'rod', post: 'rod', log: 'rod', tube: 'rod', pipe: 'rod', disc: 'rod', disk: 'rod', wheel: 'rod', capsule: 'rod', beam: 'rod', torus: 'ring', hoop: 'ring', donut: 'ring', loop: 'ring', bowl: 'cup', bucket: 'cup', pot: 'cup', cone_up: 'cone', petal: 'leaf', flag: 'cloth', sheet: 'cloth', curtain: 'cloth', banner: 'cloth', fabric: 'cloth', teardrop: 'drop', tear: 'drop', flame: 'drop',
};
const SAME_STUFF: Record<string, Stuff> = {
  wooden: 'wood', timber: 'wood', oak: 'wood', log: 'bark', branch: 'bark', rock: 'stone', stones: 'stone', brick: 'stone', concrete: 'stone', slate: 'stone', grass: 'moss', plant: 'leaf', leaves: 'leaf', petal: 'leaf', flower: 'leaf', fabric: 'cloth', wool: 'cloth', rope: 'cloth', paper: 'cloth', felt: 'cloth', light: 'glow', glowing: 'glow', emissive: 'glow', lamp: 'glow', fire: 'glow', neon: 'glow',
  metal: 'brass', gold: 'brass', copper: 'brass', iron: 'brass', steel: 'brass', bronze: 'brass', hair: 'fur', feather: 'fur', feathers: 'fur', ceramic: 'clay', porcelain: 'clay', plastic: 'clay', glass: 'clay', mud: 'clay', terracotta: 'clay',
};
const SAME_ON: Record<string, Hears> = { click: 'touch', tap: 'touch', poke: 'touch', hover: 'near', approach: 'near', close: 'near', splash: 'slap', dark: 'night', loop: 'always', idle: 'always', constant: 'always' };
const SAME_DO: Record<string, Does> = { sound: 'note', play: 'note', sing: 'note', light: 'glow', shine: 'glow', jump: 'hop', bounce: 'hop', rotate: 'spin', turn: 'spin', wiggle: 'sway', swing: 'sway', rock: 'sway', wave: 'sway', water: 'spit', squirt: 'spit', smoke: 'puff', steam: 'puff' };
const COLOURS: Record<string, string> = {
  black: '#17120f', white: '#f4ecdc', grey: '#8d8c88', gray: '#8d8c88', silver: '#b9b8b2', red: '#c4473a', crimson: '#a5302a', orange: '#d98236', amber: '#ffb347', gold: '#d9a441', golden: '#d9a441', yellow: '#efc94c', cream: '#efdcb4', beige: '#dcc494', tan: '#c59868', brown: '#7b5236', green: '#5c8a4a', olive: '#6f8a3a', teal: '#2f7f8c', turquoise: '#3fa39a', cyan: '#5fb9c4', blue: '#3c5a96', navy: '#2c3566', indigo: '#3c4a86', purple: '#7a4f8f', violet: '#8a5fa8', plum: '#8a4f7d', pink: '#d9899f', magenta: '#b8467e',
};
const word = (v: unknown): string => (typeof v === 'string' ? v.toLowerCase().trim().replace(/[\s-]+/g, '_') : '');
const oneOf = <T extends string>(v: unknown, list: readonly T[], same: Record<string, T>): T | null => {
  const w = word(v);
  if (!w) return null;
  if ((list as readonly string[]).includes(w)) return w as T;
  if (Object.hasOwn(same, w)) return same[w]!;
  for (const bit of w.split('_').reverse()) { if ((list as readonly string[]).includes(bit)) return bit as T; if (Object.hasOwn(same, bit)) return same[bit]!; }
  return null;
};
const hex2 = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');
function colour(v: unknown): string | null {
  if (typeof v === 'number' && v >= 0 && v <= 0xffffff) return `#${Math.floor(v).toString(16).padStart(6, '0')}`;
  if (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((n) => typeof n === 'number')) { const k = v.slice(0, 3).every((n) => n <= 1) ? 255 : 1; return `#${v.slice(0, 3).map((n: number) => hex2(n * k)).join('')}`; }
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase(), long = /^(?:#|0x)?([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(s)?.[1], short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s), rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s);
  if (long) return `#${long}`;
  if (short) return `#${short.slice(1).map((c) => c + c).join('')}`;
  if (rgb) return `#${rgb.slice(1).map((n) => hex2(Number(n))).join('')}`;
  for (const bit of s.split(/[^a-z]+/).reverse()) if (Object.hasOwn(COLOURS, bit)) return COLOURS[bit]!;
  return null;
}
const number = (v: unknown): number | null => { const n = typeof v === 'string' ? parseFloat(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null; };
function three(v: unknown, names: readonly (readonly string[])[]): [number, number, number] | null {
  if (typeof v === 'string' && /\d/.test(v)) v = v.match(/-?\d*\.?\d+/g);
  const list = Array.isArray(v) ? v.slice(0, 3).map(number) : isObject(v) ? names.map((n) => number(get(v as Fields, n))) : null;
  if (list?.length === 2) list.push(list[0]!);
  return list?.length === 3 && !list.includes(null) ? (list as [number, number, number]) : null;
}
const XYZ = [['x'], ['y'], ['z']], WHD = [['width', 'w', 'x'], ['height', 'h', 'y'], ['depth', 'd', 'length', 'z']];

function part(raw: Fields): { part: Part; sure: boolean } {
  const s = oneOf(get(raw, SHAPE), SHAPES, SAME_SHAPE), rawSize = get(raw, SIZE), r = number(get(raw, ['radius'])), tall = number(get(raw, ['height', 'h'])), one = number(rawSize);
  const size = three(rawSize, WHD) ?? (one !== null ? [one, one, one] : r !== null ? [r * 2, tall ?? r * 2, r * 2] : three(raw, WHD)) ?? [0.3, 0.3, 0.3];
  const p = three(get(raw, AT), XYZ) ?? three(raw, XYZ) ?? [0, 0, 0], turn = three(get(raw, ['r', 'rotation', 'rot', 'rotate', 'turn', 'angle']), XYZ), m = oneOf(get(raw, ['m', 'material', 'stuff', 'texture', 'mat']), STUFF, SAME_STUFF), limb = number(get(raw, ['limb'])), c = colour(get(raw, ['c', 'color', 'colour', 'fill']));
  return {
    sure: !!s && !!c,
    part: { s: s ?? 'block', p: [p[0], p[1], p[2]], z: size.map((v) => Math.max(0.01, Math.abs(v))) as Part['z'], ...(turn && turn.some((v) => v) ? { r: turn.map((v) => v % 360) as Part['z'] } : {}), c: c ?? (m === 'glow' ? '#ffb347' : m === 'stone' ? '#8d8c88' : m === 'leaf' || m === 'moss' ? '#6f8a3a' : '#b57a42'), ...(m ? { m } : {}), ...(limb !== null ? { limb: Math.min(7, Math.max(0, Math.round(limb))) } : {}) },
  };
}

type Box = ReturnType<typeof boxOf>;
const around = (parts: Part[]): Box => { const all = parts.map(boxOf); return { lo: [0, 1, 2].map((i) => Math.min(...all.map((b) => b.lo[i]!))) as Box['lo'], hi: [0, 1, 2].map((i) => Math.max(...all.map((b) => b.hi[i]!))) as Box['hi'] }; };
const shift = (parts: Part[], by: readonly number[]) => { for (const p of parts) p.p = p.p.map((v, i) => v + by[i]!) as Part['p']; };
const grow = (parts: Part[], k: number) => { for (const p of parts) { p.p = p.p.map((v) => v * k) as Part['p']; p.z = p.z.map((v) => Math.max(0.01, v * k)) as Part['z']; } };

/** Puts right what can be put right without changing what it is. */
export function mend(raw: unknown, want: { kind: ThingKind; spot: Spot | null; name?: string }, others: readonly Thing[] = []): Answer {
  const from = holder(raw), found = partsOf(from), top = isObject(from) ? from : {}, did = new Set<Fix>();
  if (!found) return { ok: false, why: 'none', say: 'There are no parts in it.' };
  const read = found.slice(0, 200).map(part), hangs = want.spot?.hangs ?? false, size = want.kind === 'hat' ? 0.9 : want.spot?.size ?? 2;
  if (read.some((q) => !q.sure)) did.add('shapes');
  let parts = read.map((q) => q.part);
  const most = size < 1.2 ? 30 : LIMITS.parts;
  if (parts.length > most) {
    // The biggest pieces are what it looks like. The crumbs can go.
    const big = new Set([...parts].sort((a, b) => b.z[0] * b.z[1] * b.z[2] - a.z[0] * a.z[1] * a.z[2]).slice(0, most));
    parts = parts.filter((p) => big.has(p)); did.add('fewer');
  }
  // Size first: some think in centimetres, some in kilometres.
  const wide = want.kind === 'hat' ? 0.86 : size * 1.02, high = want.kind === 'hat' ? 0.86 : size * 1.5;
  let box = around(parts);
  const middle = [(box.lo[0] + box.hi[0]) / 2, 0, (box.lo[2] + box.hi[2]) / 2], span = Math.max(box.hi[0] - box.lo[0], box.hi[2] - box.lo[2]), rise = box.hi[1] - box.lo[1];
  const reach = 2 * Math.max(...[0, 2].map((i) => Math.max(Math.abs(box.lo[i]!), Math.abs(box.hi[i]!))));
  if (reach > wide && (span <= wide || Math.hypot(middle[0]!, middle[2]!) > span * 0.1)) { shift(parts, middle.map((v) => -v)); did.add('middle'); }
  const now = Math.max(Math.min(reach, Math.max(span, 2 * Math.max(...[0, 2].map((i) => Math.max(Math.abs(around(parts).lo[i]!), Math.abs(around(parts).hi[i]!)))))) / wide, rise / high);
  if (now > 1) { grow(parts, 1 / now); did.add('smaller'); }
  else if (want.kind === 'thing' && Math.max(span, rise) < size * 0.22) { grow(parts, (size * 0.6) / Math.max(span, rise, 0.01)); did.add('bigger'); }
  box = around(parts);
  if (want.kind === 'thing') {
    const off = hangs ? -box.hi[1] : -box.lo[1];
    if (Math.abs(off) > (hangs ? 0.05 : 0.04)) { shift(parts, [0, off, 0]); did.add(hangs ? 'hook' : 'ground'); }
    // A piece that hangs a paw's width away from the rest was meant to touch it.
    for (let round = 0; round < 6; round++) {
      const boxes = parts.map(boxOf), free = looseParts(boxes, hangs).filter((i) => parts[i]!.m !== 'glow' || Math.max(...parts[i]!.z) > 0.2);
      if (!free.length) break;
      const held = boxes.flatMap((_, i) => (free.includes(i) ? [] : [i]));
      let moved = false;
      for (const i of free) {
        const gap = (j: number) => [0, 1, 2].map((k) => (boxes[j]!.lo[k]! > boxes[i]!.hi[k]! ? boxes[j]!.lo[k]! - boxes[i]!.hi[k]! + 0.01 : boxes[i]!.lo[k]! > boxes[j]!.hi[k]! ? boxes[j]!.hi[k]! - boxes[i]!.lo[k]! - 0.01 : 0));
        const best = held.map(gap).sort((a, b) => Math.hypot(...a) - Math.hypot(...b))[0];
        if (best && Math.hypot(...best) < Math.max(0.25, size * 0.2)) { shift([parts[i]!], best); did.add('joined'); moved = true; break; }
      }
      if (!moved) break;
    }
  }
  const glow = (p: Part) => 2 * (p.z[0] * p.z[1] + p.z[1] * p.z[2] + p.z[2] * p.z[0]);
  for (const lit = parts.filter((p) => p.m === 'glow').sort((a, b) => glow(b) - glow(a)); lit.length > 1 && lit.reduce((n, p) => n + glow(p), 0) > glowBudget(size);) { delete lit.shift()!.m; did.add('dimmer'); }

  const limbs = new Set(parts.map((p) => p.limb)), rawHabits = get(top, ['habits', 'behaviors', 'behaviours', 'animations', 'actions']);
  const habits = (Array.isArray(rawHabits) ? rawHabits : []).filter(isObject).flatMap((h) => {
    const on = oneOf(get(h, ['on', 'when', 'trigger', 'event']), HEARS, SAME_ON), act = oneOf(get(h, ['do', 'action', 'what', 'does', 'effect']), DOES, SAME_DO), n = number(get(h, ['n', 'note', 'strength', 'amount', 'value'])), wait = number(get(h, ['wait', 'delay'])), limb = number(get(h, ['limb']));
    if (!on || !act) return [];
    const tune = act === 'note' ? SCALE.reduce((a, b) => (Math.abs(b - (n ?? 57)) < Math.abs(a - (n ?? 57)) ? b : a), SCALE[0] as number) : null;
    if (tune !== null && (tune !== n || on === 'always')) did.add('notes');
    return [{ on: act === 'note' && on === 'always' ? ('near' as const) : on, do: act, ...(tune !== null ? { n: tune } : n !== null ? { n: Math.min(1, Math.max(0, n > 1 ? n / 100 : n)) } : {}), ...(wait !== null ? { wait: Math.min(16, Math.max(0, wait)) } : {}), ...(limb !== null && limbs.has(Math.round(limb)) ? { limb: Math.round(limb) } : {}) }];
  }).slice(0, LIMITS.habits);
  const tidy = (raw: unknown): string => [...(readLine(typeof raw === 'string' ? raw.slice(0, 120) : '', 120) ?? '').replace(/[^\p{L}\p{M}\p{N}' ,.!?-]+/gu, ' ').replace(/ {2,}/g, ' ').trim()].slice(0, LIMITS.name).join('').trim();
  let name = tidy(get(top, ['name', 'title', 'label']));
  if (!name || problems({ v: 1, kind: want.kind, name, parts, habits }, null).why.some((w) => /name/i.test(w))) { name = tidy(want.name) || (want.kind === 'hat' ? 'A hat' : 'Something new'); did.add('name'); }
  const reader = readThing({ v: 1, kind: want.kind, name, parts, habits });
  if (!reader.ok) return { ok: false, why: 'broken', say: reader.why };
  return { ok: true, thing: reader.thing, did: [...did], why: problems(reader.thing, want.kind === 'hat' ? null : want.spot, others).why };
}

/** From a whole pasted answer to a Thing. */
export function readAnswer(text: string, want: Parameters<typeof mend>[1], others: readonly Thing[] = []): Answer {
  if (!text.trim()) return { ok: false, why: 'empty', say: 'There is nothing in it yet.' };
  const best = finds(text.slice(0, 120_000)).map((f) => ({ ...f, n: goodness(f.value) })).sort((a, b) => b.n - a.n)[0];
  if (!best?.n) return { ok: false, why: 'none', say: 'There are no parts in it.' };
  const r = mend(best.value, want, others);
  return r.ok && !best.whole ? { ...r, did: [...r.did, 'cut-off'] } : r;
}
