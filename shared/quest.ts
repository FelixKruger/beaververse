// A quest is a small story made of things a body does. This file is the whole format: what a step can be, how a file is read, how the room judges
// a step from what it sees, and what one beaver's notebook holds. No clocks of its own, no network, no drawing, so that every rule can be tested.
import { FAR_PLACES } from './far-places.ts';
import { PEOPLE, SOCKETS } from './far-solids.ts';
import { groundHeight, PLACES } from './plan.ts';
import type { P3 } from './plan.ts';
import type { Mode } from './protocol.ts';
import { LOG_END, LOG_TOP } from './long-log.ts';
import { readThing } from './thing.ts';
import type { Thing } from './thing.ts';
import { hasBadWords, hasLink } from './words.ts';

/** Milliseconds in one beat. Everything in this world keeps the pond's time. */
export const BEAT = 600;

// ---------------------------------------------------------------- where

/** A named place, a named place with a few metres to the side of it, or plain metres. */
export type Where = string | [place: string, east: number, south: number] | [x: number, y: number, z: number];
const TOWN_PLACES: Record<string, P3> = { 'town-fire': [PLACES.fire.x, 0, PLACES.fire.z], 'great-tree': [-1.6, 0, -13.2], 'town-square': [-9, 0, 5], 'log-top': LOG_TOP, 'dam-hole': LOG_END };
/** Every name a file may use: a place, "place/giver", "place/start", "place/land", "place/look", or somebody who lives there. */
export function whereIs(w: Where): P3 | null {
  if (typeof w === 'string') {
    const [id = '', socket] = w.split('/'), s = SOCKETS[id];
    if (s) return socket === undefined ? s.land : socket === 'giver' || socket === 'start' || socket === 'land' || socket === 'look' ? s[socket] : null;
    return (socket === undefined && (TOWN_PLACES[id] ?? PEOPLE[id])) || null;
  }
  if (typeof w[0] === 'string') { const at = whereIs(w[0]), [, east, south] = w as [string, number, number]; return at && [at[0] + east, groundHeight(at[0] + east, at[2] + south), at[2] + south]; }
  return [...(w as P3)];
}
export const here = (w: Where): P3 => whereIs(w) ?? [0, 0, 0];

// ---------------------------------------------------------------- what

interface Said { /** What to do now, in one short line. */ say: string; /** The same for a thumb, if it is different. */ touch?: string }
export type Step = Said & (
  /** Slap a rhythm back. `beat` is when each slap falls, in beats from the first one, or "left" for whatever the last beaver left here. `count`: slap once and wait that many beats. */
  | { do: 'answer'; at: Where; r: number; beat?: number[] | 'left'; count?: number }
  /** Slap a rhythm of your own, 3 to 5 beats. It is kept for whoever comes next. */
  | { do: 'leave'; at: Where; r: number; what: 'knock' | 'echo' }
  /** Be still until something happens. */
  | { do: 'hush'; at: Where; r: number; beats: number; sit?: true; folk?: true }
  /** Be there. `from`: come down on it from at least this many metres up. `flying`: be there in the air. */
  | { do: 'reach'; at: Where; r: number; from?: number; flying?: true }
  /** Be something for a while. */
  | { do: 'pose'; at: Where; r: number; beats: number; as: 'still' | 'flat'; wear?: 'bucket' }
  /** Chew a log until it hums this note, or press your teeth into something soft. */
  | { do: 'fit'; at: Where; r: number; note?: number; near?: number; times?: number; press?: true }
  /** Bring something, in a good enough state. */
  | { do: 'carry'; what: string | string[]; to: Where; r: number; level?: number }
  /** Send something flying with your tail so that it lands there. */
  | { do: 'slap'; what: string; to: Where; near: number }
  /** Bring something down the water in one piece. */
  | { do: 'float'; what: string; to: Where; r: number }
  /** Hit it flat, from high enough. */
  | { do: 'flop'; at: Where; r: number; force: number }
  /** Stand here and look there. */
  | { do: 'lineup'; at: Where; r: number; look: Where; within: number; beats: number }
  /** Sit together, or with a thing that wanted to see it. */
  | { do: 'show'; at: Where; r: number; what?: string; beats: number }
  /** Something follows you, if you go at its pace. */
  | { do: 'lead'; what: string; to: Where; r: number }
  /** Enough weight in one spot, for a while. */
  | { do: 'prop'; at: Where; r: number; weight: number; beats: number }
  /** Sit on something all the way down. */
  | { do: 'ride'; what: string }
);
export type StepKind = Step['do'];
export const STEP_KINDS = ['answer', 'leave', 'hush', 'reach', 'pose', 'fit', 'carry', 'slap', 'float', 'flop', 'lineup', 'show', 'lead', 'prop', 'ride'] as const satisfies readonly StepKind[];

/** Something a file brings along itself. It is drawn from the same shapes as everything else people make. */
export interface OwnProp { at: Where; yaw?: number; /** In beavers. Over 1 it slows you down. */ weight?: number; slap?: true; look: Thing }
export interface Quest {
  v: 1; kind: 'quest'; id: string; zone: string; name: string; by?: string;
  /** Who asks: somebody who lives there, or nobody. */
  who?: string;
  /** Where somebody has to come to be asked. */
  at: Where;
  ask: string[]; do: string; steps: Step[];
  missed: string[]; almost: string; done: string;
  gives: { souvenir: { name: string; line: string; look?: Thing }; saying: string; know?: string };
  /** A body for somebody new, and things to move about. */
  body?: Thing; props?: Record<string, OwnProp>;
  /** Part of the big story. */
  story?: true;
  /** Nobody asks. It begins when somebody does the first step. */
  quiet?: true;
  /** How many of the seven clues somebody must know first. */
  needs?: number;
}

/** The seven clues, in no order at all. */
export const CLUES = ['secrets', 'shells', 'boat', 'jetty', 'teeth', 'giant', 'drinking'] as const;
export type Clue = (typeof CLUES)[number];
export const CLUES_NEEDED = 5;

// ---------------------------------------------------------------- judging

export interface Body { at: P3; mode: Mode; /** Milliseconds since it last moved. */ still: number }
export interface PropSeen { at: P3; level: number; inside: boolean; /** In somebody's paws. */ held: boolean; mine: boolean; resting: boolean; calm: boolean }
/** Something that has just happened. */
export type Did =
  | { k: 'slap'; at: number; power: number }
  | { k: 'land'; fell: number; flat: boolean; /** Somebody else landed flat beside you on the same beat. */ both?: boolean }
  | { k: 'fit'; hum: number }
  | { k: 'press' }
  | { k: 'rode'; what: string };
export interface Seen {
  now: number;
  me: Body;
  did?: Did;
  /** The rhythm somebody left here. */
  left?: readonly number[];
  prop?: (id: string) => PropSeen | null;
  /** Which way they look: yaw and pitch, as their own screen says. */
  look?: readonly [number, number];
  /** Everything standing on one spot, in beavers. */
  weight?: number;
}
/** What the room remembers about one step while somebody is at it. Never written down. */
export interface Memory { n: number; since: number | null; slaps: number[]; told: number }
export const blank = (n = 0): Memory => ({ n, since: null, slaps: [], told: 0 });
/** Why it went wrong. The words for it are in the file, in this order: see `MISSES`. */
export type Miss = 'first' | 'second' | 'third';
export interface Verdict { done?: true; /** How far it is, for whoever draws it. */ n?: number; nearly?: true; missed?: Miss; /** What was left behind. */ left?: number[] }

export const gap = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** Near enough on the ground, and not on another floor. */
export const beside = (a: readonly number[], b: readonly number[], r: number, high = 3): boolean => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!) <= r && Math.abs(a[1]! - b[1]!) <= high;
const AIR: ReadonlySet<Mode> = new Set<Mode>(['air', 'flail', 'glide', 'fling', 'flop']);
const REST: ReadonlySet<Mode> = new Set<Mode>(['stand', 'sit', 'lounge', 'lie', 'wave', 'shake', 'dizzy']);

/** How well somebody slapped a rhythm back. Faster or slower as a whole is fine; the shape has to be right. */
export function sameBeat(want: readonly number[], slaps: readonly number[]): 'yes' | 'nearly' | 'no' {
  if (slaps.length !== want.length || want.length < 2) return slaps.length === want.length ? 'yes' : 'no';
  const long = want[want.length - 1]! - want[0]!, took = (slaps[slaps.length - 1]! - slaps[0]!) / BEAT, pace = took / long;
  if (pace < 0.5 || pace > 2.1) return 'no';
  let off = 0, bad = 0;
  for (let i = 1; i < want.length; i++) { const e = Math.abs((slaps[i]! - slaps[0]!) / BEAT / pace - (want[i]! - want[0]!)); off = Math.max(off, e); if (e > 0.42) bad++; }
  return off <= 0.42 ? 'yes' : bad === 1 && off < 0.8 ? 'nearly' : 'no';
}
/** Slaps as beats from the first one, to the nearest half. */
export const asBeats = (slaps: readonly number[]): number[] => slaps.map((s) => Math.round(((s - slaps[0]!) / BEAT) * 2) / 2).reduce<number[]>((all, b) => { all.push(all.length ? Math.max(b, all[all.length - 1]! + 0.5) : 0); return all; }, []);
/** A clock has no rhythm. Something with a pause in it does. */
export const lively = (beats: readonly number[]): boolean => new Set(beats.slice(1).map((b, i) => b - beats[i]!)).size > 1;
/** How far `yaw` and `pitch` are from looking at a place, in degrees. */
export function offLook(from: P3, look: readonly [number, number], to: P3): number {
  const [yaw, pitch] = look, d = [to[0] - from[0], to[1] - from[1] - 1.1, to[2] - from[2]], l = Math.hypot(...d) || 1, c = Math.cos(pitch);
  return (Math.acos(Math.min(1, Math.max(-1, (Math.sin(yaw) * c * d[0]! + Math.sin(pitch) * d[1]! + Math.cos(yaw) * c * d[2]!) / l))) * 180) / Math.PI;
}

/** Stay as you are: count the beats, and start again after a twitch. */
function stay(m: Memory, ok: boolean, still: boolean, beats: number, now: number): Verdict {
  if (!ok) { const lost = m.since !== null && now - m.since > 2 * BEAT; m.since = null; return lost ? { n: 0, missed: 'first' } : {}; }
  if (!still) { const lost = m.since !== null && now - m.since > 2 * BEAT; m.since = null; return lost ? { n: 0, missed: 'first' } : {}; }
  m.since ??= now;
  const n = (now - m.since) / BEAT;
  return n >= beats ? { done: true, n: beats } : { n, ...(n > beats * 0.7 && !m.told ? ((m.told = 1), { nearly: true as const }) : {}) };
}

/** One look at one step. `m` is changed. The answer is never a promise: only `done` counts, and the room says when. */
export function judge(step: Step, s: Seen, m: Memory): Verdict {
  const { me, now, did } = s, at = (w: Where): P3 => here(w);
  switch (step.do) {
    case 'answer': {
      const there = beside(me.at, at(step.at), step.r);
      if (step.count) {
        if (did?.k === 'slap' && there) { if (did.power < 0.3) return { missed: 'second' }; if (m.since !== null) { m.since = null; return { n: 0, missed: 'first' }; } m.since = did.at; m.told = 0; return { n: 0 }; }
        if (m.since === null) return {};
        const n = (now - m.since) / BEAT;
        if (n > 1.4 && (me.still < 120 || !there)) { m.since = null; return { n: 0, missed: 'third' }; }
        return n >= step.count ? { done: true, n: step.count } : { n, ...(n > step.count - 2.2 && !m.told ? ((m.told = 1), { nearly: true as const }) : {}) };
      }
      const want = step.beat === 'left' || !step.beat ? s.left ?? [0, 1, 3] : step.beat;
      if (did?.k !== 'slap' || !there) { if (m.slaps.length && now - m.slaps[m.slaps.length - 1]! > 5 * BEAT) { m.slaps = []; return { n: 0, ...(m.n > 1 ? { missed: 'third' as const } : {}) }; } return {}; }
      m.slaps.push(did.at); m.n = m.slaps.length;
      if (m.slaps.length < want.length) return { n: m.slaps.length };
      const how = sameBeat(want, m.slaps), quick = (m.slaps[m.slaps.length - 1]! - m.slaps[0]!) / BEAT < (want[want.length - 1]! - want[0]!) * 0.5;
      m.slaps = [];
      return how === 'yes' ? { done: true, n: want.length } : how === 'nearly' ? { n: 0, nearly: true } : { n: 0, missed: quick ? 'second' : 'first' };
    }
    case 'leave': {
      const there = beside(me.at, at(step.at), step.r), last = m.slaps[m.slaps.length - 1];
      if (did?.k === 'slap' && there) { m.slaps.push(did.at); if (m.slaps.length < 5) return { n: m.slaps.length }; }
      else if (last === undefined || now - last < 2.6 * BEAT) return {};
      const beats = asBeats(m.slaps), few = m.slaps.length < (step.what === 'echo' ? 4 : 3);
      m.slaps = [];
      if (few) return { n: 0, missed: beats.length === 1 ? 'first' : 'third' };
      if (step.what === 'echo' && !lively(beats)) return { n: 0, missed: 'second' };
      return { done: true, n: beats.length, left: beats };
    }
    // Holding on with your tail up is keeping still too: in the snoring cave there is no other way.
    case 'hush': return stay(m, beside(me.at, at(step.at), step.r) && (step.sit ? me.mode === 'sit' : REST.has(me.mode) || me.mode === 'rear'), me.still > 150, step.beats, now);
    case 'pose': return stay(m, beside(me.at, at(step.at), step.r) && (step.as === 'flat' ? me.mode === 'lie' : me.mode === 'stand' || me.mode === 'sit'), me.still > 150, step.beats, now);
    case 'reach': {
      const to = at(step.at);
      if (step.flying) return AIR.has(me.mode) && gap(me.at, to) < step.r ? { done: true } : {};
      if (!step.from) return beside(me.at, to, step.r, 1.7) ? { done: true } : {};
      if (did?.k !== 'land') return {};
      const far = Math.hypot(me.at[0] - to[0], me.at[2] - to[2]);
      if (far <= step.r && did.fell >= step.from) return { done: true };
      if (far <= step.r) return now - m.told > 6000 ? ((m.told = now), { missed: 'first' }) : {};
      return did.fell >= step.from && far < step.r + 14 ? { missed: far < step.r + 5 ? 'second' : 'third' } : {};
    }
    case 'fit': {
      if (!beside(me.at, at(step.at), step.r)) return {};
      if (step.press) return did?.k === 'press' ? { done: true } : {};
      if (did?.k !== 'fit') return {};
      const off = did.hum - (step.note ?? 50);
      if (Math.abs(off) > (step.near ?? 0.7)) return { missed: Math.abs(off) < 2 ? 'third' : off > 0 ? 'first' : 'second' };
      m.n++;
      return m.n >= (step.times ?? 1) ? { done: true, n: m.n } : { n: m.n, nearly: true };
    }
    case 'carry': {
      const to = at(step.to), all = Array.isArray(step.what) ? step.what : [step.what], seen = all.map((id) => s.prop?.(id) ?? null);
      const there = seen.filter((p) => p && gap(p.at, to) <= step.r && p.level >= (step.level ?? 0) && (p.held ? p.mine : p.resting)).length;
      const n = there;
      if (there === all.length && beside(me.at, to, step.r + 14, 12)) return { done: true, n };
      const close = seen.some((p) => p?.mine && gap(p.at, to) < step.r * 2 + 8);
      if (close && !m.told) { m.told = 1; return { n, nearly: true }; }
      return n !== m.n ? ((m.n = n), { n }) : {};
    }
    case 'slap': case 'float': {
      const p = s.prop?.(step.what), to = at(step.to), r = step.do === 'slap' ? step.near : step.r;
      return p && gap(me.at, to) < 45 && (p.inside || (p.resting && gap(p.at, to) <= r)) ? { done: true } : {};
    }
    case 'flop': {
      if (did?.k !== 'land' || !beside(me.at, at(step.at), step.r, 1.4)) return did?.k === 'land' && did.flat && did.fell > 1.4 && beside(me.at, at(step.at), step.r + 5, 3) ? { missed: 'third' } : {};
      if (did.fell < 1.2) return {};
      if (!did.flat) return { missed: 'first' };
      const force = did.fell * (did.both ? 2 : 1);
      m.n += force >= step.force ? 3 : force >= step.force * 0.45 ? 1 : 0;
      return m.n >= 3 ? { done: true, n: 3 } : force < step.force * 0.45 ? { missed: 'second' } : { n: m.n, nearly: true };
    }
    case 'lineup': {
      if (!s.look || !beside(me.at, at(step.at), step.r)) { m.since = null; return {}; }
      if (offLook(me.at, s.look, at(step.look)) > step.within) { const was = m.since; m.since = null; return was === null ? {} : { n: 0 }; }
      m.since ??= now;
      const n = (now - m.since) / BEAT;
      return n >= step.beats ? { done: true, n } : { n };
    }
    case 'show': {
      const to = at(step.at), p = step.what ? s.prop?.(step.what) : null, together = !step.what || (!!p && !p.held && gap(p.at, to) <= step.r && gap(p.at, me.at) < 3);
      return stay(m, together && beside(me.at, to, step.r, 8) && (me.mode === 'lounge' || me.mode === 'sit'), true, step.beats, now);
    }
    case 'lead': { const p = s.prop?.(step.what), to = at(step.to); return p && p.calm && gap(p.at, to) <= step.r && gap(me.at, to) < step.r + 16 ? { done: true } : {}; }
    case 'prop': return beside(me.at, at(step.at), step.r + 9, 5) ? stay(m, (s.weight ?? 0) >= step.weight, true, step.beats, now) : {};
    case 'ride': return did?.k === 'rode' && did.what === step.what ? { done: true } : {};
  }
}
/** Where a step wants you, for the light that leads the way. */
export function aimOf(step: Step, prop: (id: string) => { at: P3; mine: boolean; inside: boolean } | null): P3 {
  const thing = (id: string, to: Where): P3 => { const p = prop(id); return !p || p.mine || p.inside ? here(to) : p.at; };
  switch (step.do) {
    case 'carry': { const all = Array.isArray(step.what) ? step.what : [step.what], to = here(step.to), left = all.find((id) => { const p = prop(id); return p && !p.mine && gap(p.at, to) > step.r; }); return left ? prop(left)!.at : to; }
    case 'slap': return prop(step.what)?.at ?? here(step.to);
    case 'float': case 'lead': return thing(step.what, step.to);
    case 'ride': return prop(step.what)?.at ?? LOG_TOP;
    default: return here(step.at);
  }
}

// ---------------------------------------------------------------- one beaver's notebook

export interface Open { /** Which step, from 0. */ s: number; /** How far a step that has parts has come. */ n?: number; at: number; /** Put aside: a fourth thing came along. Nothing of it is lost. */ aside?: true }
export interface QuestLog {
  v: 1;
  on: Record<string, Open>;
  /** The one the light leads to. */
  follow: string | null;
  done: Record<string, number>;
  know: string[];
  /** Places and parts of the valley they have been in. */
  been: string[];
  /** Squares of the map they have walked in, packed. */
  fog: string;
  /** Which quest's line stands beside their name, if any. */
  saying: string | null;
  /** The souvenir they wear. */
  wear: string | null;
  /** Logs ridden to the Old Dam today. */
  logs?: { day: number; n: number };
}
export const newLog = (): QuestLog => ({ v: 1, on: {}, follow: null, done: {}, know: [], been: [], fog: '', saying: null, wear: null });
/** At most this many at once. A fourth puts the oldest aside, with everything done so far. */
export const AT_ONCE = 3;

/** A notebook as it comes from the disk. A line that cannot be read is left out, and never the whole book. */
export function readLogRow(text: string | null): QuestLog {
  const log = newLog();
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(text ?? 'null') as Record<string, unknown>; } catch { return log; }
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return log;
  const obj = (v: unknown): [string, unknown][] => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : []).filter(([k]) => ID.test(k)), num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v), ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && ID.test(x)).slice(0, 200) : []);
  for (const [k, v] of obj(raw.on)) { const o = v as Partial<Open>; if (o && Number.isInteger(o.s) && o.s! >= 0 && o.s! < 9) log.on[k] = { s: o.s!, at: num(o.at) ? o.at : 0, ...(num(o.n) ? { n: o.n } : {}), ...(o.aside ? { aside: true as const } : {}) }; }
  for (const [k, v] of obj(raw.done)) if (num(v)) log.done[k] = v;
  log.know = ids(raw.know); log.been = ids(raw.been);
  log.fog = typeof raw.fog === 'string' && /^[0-9a-f]{0,400}$/.test(raw.fog) ? raw.fog : '';
  for (const k of ['follow', 'saying', 'wear'] as const) if (typeof raw[k] === 'string' && ID.test(raw[k])) log[k] = raw[k];
  const logs = raw.logs as { day?: unknown; n?: unknown } | undefined;
  if (logs && num(logs.day) && num(logs.n)) log.logs = { day: logs.day, n: logs.n };
  return log;
}
const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

/** Take something on. Returns what was put aside for it, if anything. */
export function accept(log: QuestLog, id: string, now: number): string | null {
  const was = log.on[id];
  log.on[id] = was ? { s: was.s, at: now, ...(was.n ? { n: was.n } : {}) } : { s: 0, at: now };
  log.follow = id;
  const open = Object.entries(log.on).filter(([k, o]) => !o.aside && k !== id).sort((a, b) => a[1].at - b[1].at);
  if (open.length < AT_ONCE) return null;
  open[0]![1].aside = true;
  return open[0]![0];
}
export function drop(log: QuestLog, id: string): void { delete log.on[id]; if (log.follow === id) log.follow = nextUp(log); }
const nextUp = (log: QuestLog): string | null => Object.entries(log.on).filter(([, o]) => !o.aside).sort((a, b) => b[1].at - a[1].at)[0]?.[0] ?? null;
/** One step further. True when that was the last one. */
export function further(log: QuestLog, quest: Quest, now: number): boolean {
  const o = log.on[quest.id];
  if (!o) return false;
  o.s++; delete o.n;
  if (o.s < quest.steps.length) return false;
  delete log.on[quest.id];
  log.done[quest.id] ??= now;
  log.saying ??= quest.id;
  if (quest.gives.know) learn(log, quest.gives.know);
  if (log.follow === quest.id || !log.follow) log.follow = nextUp(log);
  return true;
}
export function learn(log: QuestLog, clue: string): boolean { if (log.know.includes(clue)) return false; log.know.push(clue); return true; }
export const cluesIn = (log: QuestLog): number => log.know.filter((k) => (CLUES as readonly string[]).includes(k)).length;

/** The map in squares of 24 metres, one bit each. */
export const FOG = { cell: 24, west: -324, north: -72, wide: 27, tall: 32 } as const;
export const fogCell = (x: number, z: number): number | null => { const i = Math.floor((x - FOG.west) / FOG.cell), j = Math.floor((z - FOG.north) / FOG.cell); return i < 0 || j < 0 || i >= FOG.wide || j >= FOG.tall ? null : j * FOG.wide + i; };
export const seenIn = (fog: string, cell: number): boolean => ((parseInt(fog[cell >> 2] ?? '0', 16) >> (cell & 3)) & 1) === 1;
/** The same map with this square and its neighbours lit. */
export function lightUp(fog: string, x: number, z: number, r = 30): string {
  const bits = fog.padEnd((FOG.wide * FOG.tall) / 4, '0').split('').map((c) => parseInt(c, 16));
  for (let dx = -r; dx <= r; dx += FOG.cell / 2) for (let dz = -r; dz <= r; dz += FOG.cell / 2) { const c = Math.hypot(dx, dz) <= r ? fogCell(x + dx, z + dz) : null; if (c !== null) bits[c >> 2]! |= 1 << (c & 3); }
  return bits.map((b) => b.toString(16)).join('').replace(/0+$/, '');
}

// ---------------------------------------------------------------- reading a file

/** What a checker turns away. Every number here has a reason in the document for people who write quests. */
export const LIMITS = { steps: 5, same: 3, letters: 140, bubble: 2, stay: 40, carry: 130, props: 6, asksApart: 25 } as const;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const fromTo = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/** Reads a file as carefully as if a stranger had written it, and says in plain words what to change. */
export function readQuest(raw: unknown): { ok: true; quest: Quest } | { ok: false; why: string[] } {
  const why: string[] = [], bad = (text: string) => { why.push(text); };
  if (!isObj(raw)) return { ok: false, why: ['A quest is one JSON object.'] };
  const known = ['v', 'kind', 'id', 'zone', 'name', 'by', 'who', 'at', 'ask', 'do', 'steps', 'missed', 'almost', 'done', 'gives', 'body', 'props', 'story', 'quiet', 'needs'];
  for (const k of Object.keys(raw)) if (!known.includes(k)) bad(`"${k}" is not something a quest has. It would be ignored.`);
  if (raw.v !== 1 || raw.kind !== 'quest') bad('It starts with "v": 1 and "kind": "quest".');
  const line = (v: unknown, name: string, most: number = LIMITS.letters, least = 3): string => {
    if (typeof v !== 'string' || v.trim().length < least) { bad(`${name} is missing. It is a line of up to ${most} letters.`); return ''; }
    if (v.length > most) bad(`${name} has ${v.length} letters. ${most} is the most anybody reads.`);
    if (hasBadWords(v) || hasLink(v)) bad(`${name} has something in it that the town would not say to somebody new.`);
    return v.trim();
  };
  const id = typeof raw.id === 'string' && ID.test(raw.id) ? raw.id : (bad('"id" is the file name without .json: small letters, digits and hyphens.'), '');
  const zone = typeof raw.zone === 'string' && ['town', 'longgrass', 'sogwood', 'redleaf', 'olddam', 'whitetooth', 'windysteps', 'drop'].includes(raw.zone) ? raw.zone : (bad('"zone" is one of town, longgrass, sogwood, redleaf, olddam, whitetooth, windysteps, drop.'), 'town');
  const where = (v: unknown, name: string): Where => {
    const w = v as Where, shape = typeof v === 'string' || (Array.isArray(v) && v.length === 3 && v.slice(1).every((n) => fromTo(n, -700, 700)) && (typeof v[0] === 'string' || fromTo(v[0], -700, 700)));
    const at = shape ? whereIs(w) : null;
    if (!at) { bad(`${name} should be a named place such as "still-pool", a place and metres east and south such as ["still-pool", 3, -2], or [x, y, z]. Names: ${FAR_PLACES.map((p) => p.id).join(', ')}.`); return 'crossroads'; }
    if (Math.abs(at[0]) > 340 || at[2] < -60 || at[2] > 690) bad(`${name} is outside the world.`);
    return w;
  };
  const r = (v: unknown, name: string, lo = 0.5, hi = 16): number => (fromTo(v, lo, hi) ? v : (bad(`${name} is a distance from ${lo} to ${hi} metres.`), lo));
  const beats = (v: unknown, name: string): number => (fromTo(v, 1, LIMITS.stay) ? v : (bad(`${name}: "beats" is 1 to ${LIMITS.stay}. Longer than that and people leave.`), 8));
  const list = (v: unknown, name: string, least: number, most: number): string[] => { if (!Array.isArray(v) || v.length < least || v.length > most) { bad(`${name} is a list of ${least} to ${most} lines.`); return []; } return v.map((q, i) => line(q, `${name} ${i + 1}`)); };
  const thing = (v: unknown, name: string): Thing | undefined => { if (v === undefined) return undefined; const t = readThing(v); if (!t.ok) { bad(`${name}: ${t.why}`); return undefined; } return t.thing; };

  const props: Record<string, OwnProp> = {};
  if (raw.props !== undefined) {
    if (!isObj(raw.props) || Object.keys(raw.props).length > LIMITS.props) bad(`"props" holds at most ${LIMITS.props} things, by name.`);
    else for (const [k, v] of Object.entries(raw.props)) {
      if (!ID.test(k) || !isObj(v)) { bad(`The thing "${k}" needs a name in small letters, and "at" and "look".`); continue; }
      const look = thing(v.look, `The thing "${k}"`);
      if (!look) { if (v.look === undefined) bad(`The thing "${k}" has no "look". Draw it with parts, like everything in world/things.`); continue; }
      props[k] = { at: where(v.at, `"at" of "${k}"`), look, ...(fromTo(v.yaw, -7, 7) ? { yaw: v.yaw } : {}), ...(fromTo(v.weight, 0.1, 3) ? { weight: v.weight } : {}), ...(v.slap === true ? { slap: true as const } : {}) };
    }
  }
  const what = (v: unknown, name: string): string => { if (typeof v !== 'string' || (!BUILT_IN.has(v) && !props[v])) { bad(`${name} speaks of "${String(v)}", but nothing is called that. Put it in "props", or use one of ${[...BUILT_IN].join(', ')}.`); return 'the-sofa'; } return v; };

  const steps: Step[] = [];
  if (!Array.isArray(raw.steps) || !raw.steps.length || raw.steps.length > LIMITS.steps) bad(`A quest has 1 to ${LIMITS.steps} steps.`);
  else for (const [i, s] of raw.steps.entries()) {
    const n = `Step ${i + 1}`;
    if (!isObj(s) || !STEP_KINDS.some((k) => k === s.do)) { bad(`${n}: "do" is one of ${STEP_KINDS.join(', ')}.`); continue; }
    for (const k of ['count_of', 'collect', 'amount', 'number']) if (k in s) bad(`${n}: nobody here collects twenty of anything. "${k}" does nothing.`);
    const said = { say: line(s.say, `${n}: "say"`, 90), ...(s.touch === undefined ? {} : { touch: line(s.touch, `${n}: "touch"`, 90) }) }, at = () => where(s.at, `${n}: "at"`), to = () => where(s.to, `${n}: "to"`), rr = (lo = 0.5, hi = 16) => r(s.r, `${n}: "r"`, lo, hi);
    switch (s.do as StepKind) {
      case 'answer': {
        const beat = s.beat, count = s.count;
        if (count !== undefined ? !fromTo(count, 3, 16) : beat !== 'left' && !(Array.isArray(beat) && beat.length >= 2 && beat.length <= 6 && beat[0] === 0 && beat.every((b, j) => fromTo(b, 0, 12) && (!j || b > (beat[j - 1] as number))))) bad(`${n}: "beat" is a rhythm such as [0, 1, 3]: when each slap falls, in beats from the first. Or give "count".`);
        steps.push({ do: 'answer', at: at(), r: rr(), ...said, ...(count !== undefined ? { count: count as number } : { beat: beat as number[] | 'left' }) }); break;
      }
      case 'leave': if (s.what !== 'knock' && s.what !== 'echo') bad(`${n}: "what" is "knock" or "echo".`); steps.push({ do: 'leave', at: at(), r: rr(), what: s.what === 'echo' ? 'echo' : 'knock', ...said }); break;
      case 'hush': steps.push({ do: 'hush', at: at(), r: rr(0.5, s.folk === true ? 90 : 16), beats: beats(s.beats, n), ...(s.sit === true ? { sit: true as const } : {}), ...(s.folk === true ? { folk: true as const } : {}), ...said }); break;
      case 'reach': steps.push({ do: 'reach', at: at(), r: rr(0.8), ...(s.from === undefined ? {} : { from: r(s.from, `${n}: "from"`, 1, 40) }), ...(s.flying === true ? { flying: true as const } : {}), ...said }); break;
      case 'pose': if (s.as !== 'still' && s.as !== 'flat') bad(`${n}: "as" is "still" or "flat".`); steps.push({ do: 'pose', at: at(), r: rr(), beats: beats(s.beats, n), as: s.as === 'flat' ? 'flat' : 'still', ...(s.wear === 'bucket' ? { wear: 'bucket' as const } : {}), ...said }); break;
      case 'fit': if (s.press !== true && !fromTo(s.note, 36, 62)) bad(`${n}: "note" is what the log should hum, 36 to 62. A plain log hums 50, and thinner in the middle is lower.`); steps.push({ do: 'fit', at: at(), r: rr(), ...(s.press === true ? { press: true as const } : { note: Number(s.note), near: fromTo(s.near, 0.4, 3) ? s.near : 0.7, times: fromTo(s.times, 1, 3) ? Math.round(s.times) : 1 }), ...said }); break;
      case 'carry': { const w = Array.isArray(s.what) ? s.what.slice(0, 2).map((q) => what(q, n)) : what(s.what, n); steps.push({ do: 'carry', what: w, to: to(), r: rr(1), ...(fromTo(s.level, 0, 1) ? { level: s.level } : {}), ...said }); break; }
      case 'slap': steps.push({ do: 'slap', what: what(s.what, n), to: to(), near: r(s.near, `${n}: "near"`, 0.8, 8), ...said }); break;
      case 'float': steps.push({ do: 'float', what: what(s.what, n), to: to(), r: rr(1, 30), ...said }); break;
      case 'flop': steps.push({ do: 'flop', at: at(), r: rr(), force: r(s.force, `${n}: "force"`, 2, 20), ...said }); break;
      case 'lineup': steps.push({ do: 'lineup', at: at(), r: rr(), look: where(s.look, `${n}: "look"`), within: fromTo(s.within, 4, 45) ? s.within : 14, beats: beats(s.beats ?? 3, n), ...said }); break;
      case 'show': steps.push({ do: 'show', at: at(), r: rr(1), beats: beats(s.beats, n), ...(s.what === undefined ? {} : { what: what(s.what, n) }), ...said }); break;
      case 'lead': steps.push({ do: 'lead', what: what(s.what, n), to: to(), r: rr(1), ...said }); break;
      case 'prop': steps.push({ do: 'prop', at: at(), r: rr(), weight: r(s.weight, `${n}: "weight"`, 0.5, 6), beats: beats(s.beats, n), ...said }); break;
      case 'ride': steps.push({ do: 'ride', what: what(s.what, n), ...said }); break;
    }
  }
  for (const k of STEP_KINDS) if (steps.filter((s) => s.do === k).length > LIMITS.same) bad(`"${k}" comes more than ${LIMITS.same} times. The third time it is work.`);
  for (let i = 1; i < steps.length; i++) if (steps[i]!.do === 'carry' && steps[i - 1]!.do === 'carry') bad(`Steps ${i} and ${i + 1} are both "carry". Let something else happen in between.`);
  for (const [i, s] of steps.entries()) if (s.do === 'carry' && !Array.isArray(s.what) && props[s.what]) { const far = Math.hypot(here(s.to)[0] - here(props[s.what]!.at)[0], here(s.to)[2] - here(props[s.what]!.at)[2]); if (far > 60) bad(`Step ${i + 1} carries something ${Math.round(far)} metres. 60 is the most; that is already 24 seconds.`); }

  const ask = raw.quiet === true ? (raw.ask === undefined ? [] : list(raw.ask, '"ask"', 1, LIMITS.bubble)) : list(raw.ask, '"ask"', 1, LIMITS.bubble), missed = list(raw.missed, '"missed" (what somebody says when it goes wrong, and it should be funny)', 1, 3);
  const g = isObj(raw.gives) ? raw.gives : (bad('"gives" holds a "souvenir" with a name and a line, and a "saying".'), {}), s = isObj(g.souvenir) ? g.souvenir : (bad('"gives.souvenir" has a "name" and a "line".'), {}), look = thing(s.look, 'The souvenir');
  if (raw.who !== undefined && (typeof raw.who !== 'string' || !PEOPLE[raw.who])) bad(`Nobody called ${JSON.stringify(raw.who)} lives here. People: ${Object.keys(PEOPLE).join(', ')}. Or draw somebody new in "body".`);
  if (raw.by !== undefined && (typeof raw.by !== 'string' || raw.by.length > 39 || !/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(raw.by))) bad('"by" is a name to thank, up to 39 letters. No links or addresses.');
  const body = thing(raw.body, 'The body'), quest: Quest = {
    v: 1, kind: 'quest', id, zone, name: line(raw.name, '"name"', 48), at: where(raw.at, '"at"'), ask, do: line(raw.do, '"do" (what somebody has to do, in one line)', 90), steps, missed, almost: line(raw.almost, '"almost"'), done: line(raw.done, '"done" (what is different in the world now)'),
    gives: { souvenir: { name: line(s.name, 'The souvenir\'s "name"', 40), line: line(s.line, 'The souvenir\'s "line"', 90), ...(look ? { look } : {}) }, saying: line(g.saying, '"gives.saying" (what people say about you, after "They")', 60), ...(typeof g.know === 'string' && ID.test(g.know) ? { know: g.know } : {}) },
    ...(typeof raw.by === 'string' ? { by: raw.by } : {}), ...(typeof raw.who === 'string' ? { who: raw.who } : {}), ...(body ? { body } : {}), ...(Object.keys(props).length ? { props } : {}), ...(raw.story === true ? { story: true as const } : {}), ...(raw.quiet === true ? { quiet: true as const } : {}), ...(fromTo(raw.needs, 1, 7) ? { needs: Math.round(raw.needs) } : {}),
  };
  return why.length ? { ok: false, why } : { ok: true, quest };
}
/** Things that stand in the valley already. */
export const BUILT_IN: ReadonlySet<string> = new Set(['the-sofa', 'fish-bowl', 'oar-1', 'oar-2', 'agnes', 'nibs', 'otis', 'clay', 'torch', 'peg-table', 'the-bees', 'long-log']);
