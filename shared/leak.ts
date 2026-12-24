// One Leak Too Many: the rules of the town's own event, and nothing else. Pure numbers and names.
//
// Holes open in the dam, always one more than there are beavers at it. A hole is held by somebody sitting on it, by a
// chewed log that fits, or by a hat for a moment. When every hole of a stretch but one has been held for eight beats,
// the dam plays a chord and the last hole shoots whoever stands in front of it across the town into the pond.
import { RINGS } from './log.ts';
import type { LogShape } from './log.ts';
import { DAM, damPoint, groundHeight, rideAt, RIDE_LENGTH, stairPoint, STAIR } from './plan.ts';
import type { P3 } from './plan.ts';
import { POND } from './pond.ts';
import type { Throw } from './slings.ts';

/** Everything in beats of the pond, 0.6 seconds each, unless it says otherwise. */
export const LEAK = {
  /** Beats a stretch has to be held, and how often the dam counts who is there. */
  hold: 8, look: 8,
  /** With company in town the count waits this long, so that everybody can get there. From this many lamps on nothing new opens in a stretch. */
  gather: 20, sure: 4,
  /** Ten seconds: how long somebody who touched the dam still counts. */
  touch: 17,
  /** The most holes at once, and the most in one stretch. */
  most: 31, stretch: 8,
  /** From the last lamp to the first shot, and from stepping in front of the open hole to the next one. */
  windUp: 4, again: 3,
  /** How long the open hole goes on shooting after the last shot, and at most. */
  fun: 36, funMost: 110,
  /** A hat holds this long, and then its beaver needs it on its head for a while. */
  hat: 4, hatRest: 12,
  /** Nobody came. Everybody left. Nobody managed. The very end: six minutes. */
  nobody: 150, gone: 90, limit: 500, end: 600,
  /** Milliseconds: from one event to the next by the plug, and how long the square stays wet. */
  restMs: 10 * 60_000, floodMs: 60 * 60_000,
  /** Metres from a hole that count as touching the dam, from its seat that count as sitting, and names on the plank. */
  near: 3.2, seat: 1.3, names: 8,
} as const;
export const BEAT_MS = 600;

// ---------------------------------------------------------------- where holes can open

export interface Place {
  id: number;
  /** The middle of the mouth. */
  at: P3;
  /** Which way the water leaves: about y, and up from level. */
  yaw: number; pitch: number;
  /** Where the feet of whoever sits on it are, and the ground to stand on in front of it. */
  seat: P3; stand: P3;
  /** Its own note, and how wide it is: 0 slim, 1 middling, 2 wide. Low notes come out of wide holes. */
  note: number; size: 0 | 1 | 2;
  stretch: number;
}

const wide = (note: number): 0 | 1 | 2 => (note >= 66 ? 0 : note >= 55 ? 1 : 2);
type Spot = Omit<Place, 'id' | 'note' | 'size' | 'stretch'>;
/** On the face of the wall. `s` is metres along it from due north, `high` metres above the ground there, `r` how far out the mouth reaches. */
function wall(s: number, high: number, r = 38.4): Spot {
  const a = s / 40, front = damPoint(a, r - 1.7), ground = groundHeight(front[0], front[2]), back = damPoint(a, r), seat = damPoint(a, r - 0.2, ground + high - 0.42);
  return { at: [back[0], ground + high, back[2]], yaw: -a, pitch: 0.1, seat, stand: [front[0], ground, front[2]] };
}
/** Beside the stair: the steps are the floor. */
function step(s: number): Spot {
  const a = s / 40, t = (STAIR.from - a) / (STAIR.from - STAIR.to), y = stairPoint(t)[1];
  return { at: damPoint(a, 39.0, y + 1.12), yaw: -a, pitch: 0.12, seat: damPoint(a, 38.62, y + 0.62), stand: damPoint(a, 38.0, y) };
}
/** On the walk along the top, east of the stair, where they blow straight up. The tunnel of the flume stands across the way further west. */
function crest(a: number): Spot {
  return { at: damPoint(a, 43, DAM.crest + 0.5), yaw: -a, pitch: 1.42, seat: damPoint(a, 43, DAM.crest + 0.46), stand: damPoint(a, 41.9, DAM.crest) };
}
/** Low on a leg of the flume, close to the pond. */
function leg(side: number): Spot {
  const g = rideAt(RIDE_LENGTH - 1.5).at, x = g[0] - side * 1.35 + side * 0.08, z = g[2] + side * 0.35, yaw = side > 0 ? -1.0 : 1.0, ground = groundHeight(x + Math.sin(yaw) * 1.7, z + Math.cos(yaw) * 1.7);
  return { at: [x + Math.sin(yaw) * 0.42, ground + 1.1, z + Math.cos(yaw) * 0.42], yaw, pitch: 0.16, seat: [x + Math.sin(yaw) * 0.62, ground + 0.68, z + Math.cos(yaw) * 0.62], stand: [x + Math.sin(yaw) * 1.9, ground, z + Math.cos(yaw) * 1.9] };
}

/** Five stretches of eight. In each the first ones open first, so few beavers are close enough to shout. Every stretch is a chord of its own, and all of them together are one too. */
const STRETCHES: { holes: Spot[]; notes: number[] }[] = [
  { holes: [wall(-14.0, 1.2), wall(-11.6, 1.25), wall(-9.3, 1.15, 37.5), wall(-7.6, 1.2, 34.35), wall(-21.7, 1.2), leg(1), leg(-1), wall(-24.1, 1.3)], notes: [62, 57, 66, 50, 69, 74, 78, 45] },
  { holes: [wall(29.3, 1.15), wall(31.7, 1.2), wall(26.0, 1.3), wall(34.1, 1.15), wall(22.4, 1.3, 37.6), wall(20.2, 1.35), wall(18.4, 1.4), wall(16.6, 1.2, 34.2)], notes: [59, 66, 54, 71, 62, 47, 74, 50] },
  { holes: [step(32.4), step(29.6), step(37.9), step(23.4), step(43.5), step(20.6), step(45.7), step(47.9)], notes: [57, 64, 69, 52, 76, 45, 71, 81] },
  { holes: [crest(0.5), crest(0.55), crest(0.61), crest(0.665), crest(0.77), crest(0.82), crest(0.87), crest(0.92)], notes: [66, 62, 69, 57, 74, 50, 78, 59] },
  { holes: [wall(-45.4, 1.2), wall(-47.5, 1.25), wall(-49.6, 1.2), wall(-40.7, 1.3), wall(-43.6, 0.9), wall(-37.2, 1.2, 37.4), wall(-35.2, 1.15, 37.4), wall(-33.2, 1.2, 34.75)], notes: [62, 54, 69, 59, 66, 47, 76, 71] },
];
export const HOLES: readonly Place[] = STRETCHES.flatMap(({ holes, notes }, stretch) => holes.map((h, i) => ({ ...h, id: stretch * 8 + i, note: notes[i]!, size: wide(notes[i]!), stretch })));

/** The big wooden plug at the foot of the dam. Whoever pulls it starts a leak test. */
export const PLUG = (() => { const a = -17.1 / 40, at = damPoint(a, 38.55), front = damPoint(a, 36.9), ground = groundHeight(front[0], front[2]); return { at: [at[0], ground + 1.05, at[2]] as P3, yaw: -a, stand: [front[0], ground, front[2]] as P3 }; })();

const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** The way there on foot, more or less: up the dam is a long way round. */
const way = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!) + 4 * Math.abs(a[1]! - b[1]!);
/** Metres to the nearest place somebody could stop a hole from. */
export const toPlace = (at: P3, p: Place): number => Math.min(gap(at, p.stand), gap(at, p.seat));
/** Standing where the water would hit you. */
export function inFront(at: P3, p: Place): boolean {
  const dx = at[0] - p.at[0], dz = at[2] - p.at[2], up = p.pitch > 1;
  if (Math.abs(at[1] - p.stand[1]) > 1.7) return false;
  if (up) return Math.hypot(dx, dz) < 1.5;
  const ahead = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw), side = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
  return ahead > -0.5 && ahead < 3.6 && Math.abs(side) < 1.35;
}

/** A plain log only fits a wide hole. The more is chewed off, the slimmer the hole it stops. */
export const thickness = (log: LogShape): number => log.cut.reduce((a, b) => a + b, 0) / RINGS;
const FITS: readonly [from: number, to: number][] = [[0, 74], [58, 93], [86, 101]];
export const fits = (size: 0 | 1 | 2, log: LogShape): boolean => { const t = thickness(log), [from, to] = FITS[size]; return t >= from && t <= to; };
export const tooFat = (size: 0 | 1 | 2, log: LogShape): boolean => thickness(log) > FITS[size][1];

/** The way from a hole to the pond: up over the roofs and down into the middle. `n` spreads people out, so that nobody lands on anybody. */
export function shotFrom(p: Place, n: number): Throw {
  const turn = n * 2.39996 + p.id, r = n % 5 === 0 ? 0.5 : 1.5, to: P3 = [Math.sin(turn) * r * 1.1, POND.water, Math.cos(turn) * r * 2.2];
  const from: P3 = [p.at[0] + Math.sin(p.yaw) * 0.5, p.at[1] - 0.2, p.at[2] + Math.cos(p.yaw) * 0.5], close = Math.hypot(to[0] - from[0], to[2] - from[2]) < 24;
  return { sling: { id: `leak-${p.id}`, label: '', from: [from[0], from[2]], to: [to[0], to[2]] } as Throw['sling'], from, to, time: close ? 2.1 : 3.2, high: close ? 6.6 : 15.4, yaw: Math.atan2(to[0] - from[0], to[2] - from[2]), pond: true };
}

// ---------------------------------------------------------------- what the room keeps

export type How = 'sit' | 'log' | 'hat' | 'plonk';
/** One small record: which place, and what is in it. */
export interface Hole { p: number; k?: How; by?: string; /** Since when, and for a hat until when. */ since?: number; until?: number; /** A log's wood and how thick it is. */ wood?: number; thick?: number }
/** `lit` lamps are burning. `done` is when it was finished, `last` its open hole, and `fire` when that shoots next. */
export interface Stretch { id: number; lit: number; done?: number; last?: number; fire?: number; shots: number; over?: number; rest?: number }
/** Things that happen once. The picture and the sound are made from these. */
export type Deed =
  | { d: 'open'; p: number; by?: string }
  | { d: 'cork'; p: number; left?: true }
  | { d: 'sit' | 'up' | 'hat' | 'hat-off'; p: number; by: string }
  | { d: 'log'; p: number; by: string }
  | { d: 'wrong'; p: number; by: string; fat: boolean }
  | { d: 'plonk-in' | 'plonk-out'; p: number }
  | { d: 'chord'; s: number; p: number; together: number }
  | { d: 'wind-up'; p: number }
  | { d: 'shot'; p: number; who: string[]; n: number; plonk?: true };
export interface Beaver { id: string; name: string; at: P3; hat: boolean }
/** `s` is the stretch they came to, `helped` whether they held anything since they began to count, `idle` since when they only stand about. */
interface Crew { seen: number; near: boolean; s?: number; helped?: boolean; idle?: number; hole?: number; hatAt?: number }
export type Ending = 'open' | 'flood' | 'quiet';
export interface SavedLeak { b: number; holes: Hole[]; stretches: Stretch[]; helpers: [string, string, number][]; plonked: boolean; touched: number }

/** Beats from Old Plonk leaving his stump to him being stuck in the dam. */
export const PLONK_FLIES = 5;
const held = (h: Hole): boolean => !!h.k && h.k !== 'plonk';

export class LeakSim {
  holes: Hole[] = [];
  stretches: Stretch[] = [];
  /** Everybody who held a hole, by id: name and beats held. */
  readonly helpers = new Map<string, { name: string; beats: number }>();
  /** Counted from the start. */
  beat = 0;
  ended: Ending | null = null;
  private readonly crew = new Map<string, Crew>();
  private deeds: Deed[] = [];
  /** The last beat on which anybody was at the dam. */
  private touched = 0;
  private plonked = false;
  private early = false;
  /** After a restart everybody gets a moment to come back before their holes are closed. */
  private patience = 0;
  /** Set whenever something worth telling has changed. */
  fresh = true;

  save(): SavedLeak { return { b: this.beat, holes: this.holes.filter((h) => h.k !== 'sit' && h.k !== 'hat').concat(this.holes.filter((h) => h.k === 'sit' || h.k === 'hat').map(({ p }) => ({ p }))), stretches: this.stretches.map((s) => ({ ...s })), helpers: [...this.helpers].map(([id, h]) => [id, h.name, h.beats]), plonked: this.plonked, touched: this.touched }; }
  static load(s: SavedLeak): LeakSim {
    const sim = new LeakSim();
    sim.beat = s.b; sim.holes = s.holes.map((h) => ({ ...h })); sim.stretches = s.stretches.map((q) => ({ ...q })); sim.plonked = s.plonked; sim.touched = s.b; sim.patience = s.b + 30;
    for (const [id, name, beats] of s.helpers) sim.helpers.set(id, { name, beats });
    return sim;
  }
  take(): Deed[] { const d = this.deeds; this.deeds = []; return d; }
  private say(d: Deed): void { this.deeds.push(d); this.fresh = true; }

  private hole(p: number): Hole | undefined { return this.holes.find((h) => h.p === p); }
  private of(s: Stretch): Hole[] { return this.holes.filter((h) => HOLES[h.p]!.stretch === s.id); }
  private get going(): Stretch[] { return this.stretches.filter((s) => s.done === undefined); }
  /** Beavers who count just now. */
  get beavers(): number { let n = 0; for (const c of this.crew.values()) if (this.counts(c)) n++; return n; }
  private counts(c: Crew): boolean { return c.seen >= 0 && this.beat - c.seen <= LEAK.touch; }
  get success(): boolean { return this.stretches.some((s) => s.done !== undefined); }
  get hadPlonk(): boolean { return this.plonked; }
  sitting(id: string): number | null { return this.holes.find((h) => h.k === 'sit' && h.by === id)?.p ?? null; }

  // ---- what somebody does. Each returns why not, or null.

  private reach(b: Beaver, p: number): Hole | string {
    const place = HOLES[p], h = place && this.hole(p);
    if (!h) return 'gone';
    if (toPlace(b.at, place!) > LEAK.near) return 'far';
    if (this.stretches.find((s) => s.id === place!.stretch)?.done !== undefined) return 'blowing';
    if (h.k === 'sit' || h.k === 'log' || h.k === 'plonk') return h.by === b.id ? h : 'taken';
    return h;
  }
  private touch(b: Beaver, p: number): Crew {
    const c: Crew = this.crew.get(b.id) ?? { seen: -1, near: true }, counted = this.counts(c);
    c.seen = this.beat; c.helped = true; delete c.idle; c.hole = p; c.s = HOLES[p]!.stretch;
    this.crew.set(b.id, c);
    if (!this.helpers.has(b.id)) this.helpers.set(b.id, { name: b.name, beats: 0 });
    this.touched = this.beat;
    if (!counted && this.holesGoing() < this.want) this.open(b.at, b.id);
    return c;
  }
  sit(b: Beaver, p: number): string | null {
    const h = this.reach(b, p);
    if (typeof h === 'string') return h;
    if (h.k === 'sit') return null;
    this.up(b.id);
    if (h.k === 'hat') this.say({ d: 'hat-off', p, by: h.by! });
    delete h.until; h.k = 'sit'; h.by = b.id; h.since = this.beat;
    this.touch(b, p); this.say({ d: 'sit', p, by: b.id });
    return null;
  }
  up(id: string): void { for (const h of this.holes) if (h.k === 'sit' && h.by === id) { this.empty(h); this.say({ d: 'up', p: h.p, by: id }); } }
  private empty(h: Hole): void { delete h.k; delete h.by; delete h.since; delete h.until; delete h.wood; delete h.thick; this.fresh = true; }
  log(b: Beaver, p: number, log: LogShape): string | null {
    const h = this.reach(b, p);
    if (typeof h === 'string') return h;
    if (h.k === 'sit') return 'taken';
    this.touch(b, p);
    if (!fits(HOLES[p]!.size, log)) { this.say({ d: 'wrong', p, by: b.id, fat: tooFat(HOLES[p]!.size, log) }); return null; }
    if (h.k === 'hat') this.say({ d: 'hat-off', p, by: h.by! });
    delete h.until; Object.assign(h, { k: 'log', by: b.id, since: this.beat, wood: log.wood, thick: Math.round(thickness(log)) });
    this.helpers.get(b.id)!.beats += LEAK.hold;
    this.say({ d: 'log', p, by: b.id });
    return null;
  }
  hat(b: Beaver, p: number): string | null {
    const h = this.reach(b, p);
    if (typeof h === 'string') return h;
    if (!b.hat) return 'bare';
    if (h.k) return 'taken';
    const c = this.touch(b, p);
    if (c.hatAt !== undefined && this.beat < c.hatAt) return 'wet';
    c.hatAt = this.beat + LEAK.hat + LEAK.hatRest;
    Object.assign(h, { k: 'hat', by: b.id, since: this.beat, until: this.beat + LEAK.hat });
    this.say({ d: 'hat', p, by: b.id });
    return null;
  }
  /** Gone from the room altogether. The dam closes the hole behind them at once, and nobody else loses a beat by it. */
  leave(id: string): void {
    const c = this.crew.get(id), was = this.sitting(id) ?? c?.hole;
    for (const h of this.holes) if (h.by === id && (h.k === 'sit' || h.k === 'hat')) this.empty(h);
    const counted = !!c && this.counts(c);
    this.crew.delete(id);
    if (counted) this.fewer(was, true);
  }
  /** Forgotten altogether. */
  erase(id: string): void { this.leave(id); this.helpers.delete(id); for (const h of this.holes) if (h.by === id) h.by = ''; this.fresh = true; }

  // ---- opening and closing

  private get want(): number { return Math.min(LEAK.most - this.stretches.filter((s) => s.done !== undefined).length, Math.max(2, this.beavers + 1)); }
  private open(at: P3 | null, by?: string): boolean {
    const going = this.going, free = (s: number) => HOLES.filter((p) => p.stretch === s && !this.hole(p.id));
    const count = (s: Stretch) => this.of(s).length, all = going.reduce((n, s) => n + count(s), 0);
    // More than one stretch can hold: the dam starts another.
    if (!going.length || all + 1 > going.length * LEAK.stretch) {
      const unused = STRETCHES.map((_, i) => i).filter((i) => !this.stretches.some((s) => s.id === i));
      const next = at ? unused.sort((a, b) => Math.min(...free(a).map((p) => way(at, p.stand))) - Math.min(...free(b).map((p) => way(at, p.stand))))[0] : unused[0];
      if (next === undefined) return false;
      const s: Stretch = { id: next, lit: 0, shots: 0 };
      this.stretches.push(s); going.push(s);
    }
    // Never late in a count: whoever comes then must not cost the others their eight beats.
    const room = going.filter((s) => count(s) < LEAK.stretch && !(s.lit >= LEAK.sure && count(s) >= 2));
    if (!room.length) return false;
    const small = Math.min(...room.map(count)), pool = room.filter((s) => count(s) === small || (small >= 3 && at)).flatMap((s) => free(s.id));
    const p = at ? pool.sort((a, b) => way(at, a.stand) - way(at, b.stand))[0] : pool[0];
    if (!p) return false;
    this.holes.push({ p: p.id });
    this.say({ d: 'open', p: p.id, ...(by ? { by } : {}) });
    return true;
  }
  /** A cork goes in: into the hole they left if it is free, or else into one that nobody holds. */
  private fewer(was: number | undefined, left = false): void {
    const going = this.going, open = this.holes.filter((h) => going.some((s) => s.id === HOLES[h.p]!.stretch));
    if (open.length <= this.want) return;
    const loose = open.filter((h) => !h.k), h = loose.find((q) => q.p === was) ?? loose.sort((a, b) => HOLES[b.p]!.id - HOLES[a.p]!.id)[0] ?? open.find((q) => q.k === 'log');
    if (!h) return;
    this.holes.splice(this.holes.indexOf(h), 1);
    this.say({ d: 'cork', p: h.p, ...(left ? { left: true as const } : {}) });
  }

  // ---- time

  /** Who is where, a few times a second: arrivals, and people who have walked off their seat. */
  watch(folk: readonly Beaver[]): void {
    if (this.ended) return;
    const here = new Map(folk.map((b) => [b.id, b]));
    for (const h of this.holes) if (h.k === 'sit') { const b = here.get(h.by!); /* The step onto the seat may still be on its way. */ if (!b || (this.beat - h.since! > 2 && gap(b.at, HOLES[h.p]!.seat) > LEAK.seat)) { const by = h.by!; this.empty(h); this.say({ d: 'up', p: h.p, by }); } }
    for (const id of this.crew.keys()) if (!here.has(id)) this.leave(id);
    if (this.beat < 5) return;
    const going = this.going, places = HOLES.filter((p) => going.some((s) => s.id === p.stretch));
    for (const b of folk) {
      const near = places.some((p) => toPlace(b.at, p) < LEAK.near), c = this.crew.get(b.id);
      if (!near) { if (c) c.near = false; continue; }
      if (c?.near) continue;
      const crew: Crew = c ?? { seen: -1, near: true };
      crew.near = true;
      this.crew.set(b.id, crew);
      // Walking up and down does not count for longer, and whoever only stood about the last time counts again once they hold something.
      if (this.counts(crew) || (crew.idle !== undefined && this.beat - crew.idle < 100)) continue;
      crew.seen = this.beat; crew.helped = false; delete crew.idle; this.touched = this.beat;
      crew.s = places.reduce((best, p) => (toPlace(b.at, p) < toPlace(b.at, best) ? p : best)).stretch;
      // Come late, and a hole opens in front of you.
      if (this.holesGoing() < this.want) this.open(b.at, b.id);
    }
  }
  private holesGoing(): number { const going = this.going; return this.holes.filter((h) => going.some((s) => s.id === HOLES[h.p]!.stretch)).length; }

  /** One whole beat. `alone` is whether there is only one beaver in town, so that Old Plonk is needed. */
  tick(folk: readonly Beaver[], alone: boolean): void {
    if (this.ended) return;
    this.early = !alone && this.beat < LEAK.gather;
    const b = ++this.beat;
    if (b === 2 || b === 4) this.open(null);
    for (const h of this.holes) {
      if (h.k === 'hat' && b >= h.until!) { const by = h.by!; this.empty(h); this.say({ d: 'hat-off', p: h.p, by }); }
      if (h.k === 'sit' || h.k === 'hat') { const c = this.crew.get(h.by!); if (c) c.seen = b; const q = this.helpers.get(h.by!); if (q) q.beats++; this.touched = b; }
    }
    // Whose log is in and who waits beside it has not left.
    for (const h of this.holes) if (h.k === 'log') { const c = this.crew.get(h.by!); if (c?.near && c.seen >= 0) c.seen = b; }
    if (b % LEAK.look === 0) this.look();
    this.wood(alone);
    for (const s of [...this.stretches]) if (s.done === undefined) this.count(s); else this.blow(s, folk);
    this.finish();
  }

  /** Every eight beats: who is still at it? */
  private look(): void {
    for (const [id, c] of this.crew) if (!this.counts(c) && c.seen >= 0) { const was = c.hole; c.seen = -1; if (!c.helped) c.idle = this.beat; else if (!c.near) this.crew.delete(id); if (this.beat >= this.patience) this.fewer(was, true); }
    if (this.beat >= this.patience) for (let i = 0; i < 6 && this.holesGoing() > this.want; i++) this.fewer(undefined);
    for (let i = 0; i < 6 && this.holesGoing() < this.want && this.beat >= LEAK.look && this.going.length; i++) if (!this.open(null)) break;
    // Two loose holes here and too few to play with there: one moves over.
    const going = this.going, poor = going.find((s) => this.of(s).length < 3), rich = going.find((s) => s !== poor && !s.lit && this.of(s).filter((h) => !h.k).length > 1);
    if (poor && rich && !poor.lit && going.length > 1) {
      const h = this.of(rich).filter((q) => !q.k).at(-1)!, p = HOLES.find((q) => q.stretch === poor.id && !this.hole(q.id));
      if (p) { this.holes.splice(this.holes.indexOf(h), 1); this.say({ d: 'cork', p: h.p }); this.holes.push({ p: p.id }); this.say({ d: 'open', p: p.id }); }
    }
  }

  /** Old Plonk fills in for a missing friend. He leaks, so his hole is always the one that is left. */
  private wood(alone: boolean): void {
    const [s] = this.going, inside = this.holes.find((h) => h.k === 'plonk'), few = this.beavers <= 1;
    if (inside) { if (!few && s && s.lit < LEAK.sure) { this.empty(inside); this.say({ d: 'plonk-out', p: inside.p }); } return; }
    if (!s || !few || this.success || this.beat < 5 || this.going.length > 1 || !(alone || this.beat >= 24)) return;
    const open = this.of(s), loose = open.filter((h) => !h.k);
    if (open.length !== 2 || !loose.length || s.lit > 2) return;
    // Not the one somebody is walking up to.
    const mine = [...this.crew.values()].find((c) => this.counts(c))?.hole, h = loose.filter((q) => q.p !== mine).at(-1) ?? loose[0]!;
    h.k = 'plonk'; h.since = this.beat + PLONK_FLIES; this.plonked = true;
    this.say({ d: 'plonk-in', p: h.p });
  }

  private count(s: Stretch): void {
    const all = this.of(s), loose = all.filter((h) => !held(h)), ok = !this.early && all.length >= 2 && loose.length <= 1 && all.some(held) && !loose.some((h) => h.k === 'plonk' && this.beat < h.since!);
    // Getting up costs a lamp a beat, not all of them. Nobody can undo in a moment what everybody held.
    const lit = Math.max(0, Math.min(LEAK.hold, s.lit + (ok ? 1 : -1)));
    if (lit !== s.lit) { s.lit = lit; this.fresh = true; }
    if (lit < LEAK.hold) return;
    // Everything held, even the last one? Then it is whoever sat down last.
    const last = loose[0] ?? all.filter((h) => h.k === 'sit').sort((a, b) => b.since! - a.since!)[0] ?? all.at(-1)!;
    s.done = this.beat; s.last = last.p; s.fire = this.beat + LEAK.windUp; s.over = this.beat + LEAK.fun;
    const together = 1 + this.stretches.filter((q) => q !== s && q.done !== undefined && this.beat - q.done <= LEAK.hold).length;
    this.holes = this.holes.filter((h) => h === last || HOLES[h.p]!.stretch !== s.id);
    // Whoever played here is done here, and must not keep holes open anywhere else.
    for (const c of this.crew.values()) if (c.s === s.id) { c.seen = -1; c.near = false; delete c.hole; }
    this.say({ d: 'chord', s: s.id, p: last.p, together });
  }

  /** The open hole after the chord. It shoots, and then it shoots whoever wants a go. */
  private blow(s: Stretch, folk: readonly Beaver[]): void {
    const h = this.hole(s.last!), p = HOLES[s.last!]!;
    if (!h) return;
    const who = () => folk.filter((q) => inFront(q.at, p) || (h.k === 'sit' && h.by === q.id)).map((q) => q.id);
    if (s.fire !== undefined && this.beat >= s.fire) {
      const plonk = h.k === 'plonk', list = who();
      this.empty(h);
      delete s.fire; s.rest = this.beat + 3; s.shots++;
      if (list.length || plonk) s.over = Math.min(s.done! + LEAK.funMost, this.beat + LEAK.fun);
      this.say({ d: 'shot', p: p.id, who: list, n: s.shots, ...(plonk ? { plonk: true as const } : {}) });
    } else if (s.fire === undefined && this.beat >= s.rest! && this.beat < s.over! && who().length) { s.fire = this.beat + LEAK.again; this.say({ d: 'wind-up', p: p.id }); }
  }

  private finish(): void {
    const b = this.beat, going = this.going, blowing = this.stretches.some((s) => s.done !== undefined && (b < s.over! || s.fire !== undefined));
    if (this.success) {
      // Whoever is still at another stretch may finish it.
      const busy = going.some((s) => this.of(s).some(held)) && b < LEAK.limit;
      if ((!blowing && !busy) || b >= LEAK.end) this.close('open');
    } else if (!this.helpers.size) { if (b - this.touched >= LEAK.nobody || b >= LEAK.limit) this.close('quiet'); }
    else if (b >= LEAK.limit || b - this.touched >= LEAK.gone) this.close('flood');
  }
  private close(how: Ending): void { this.ended = how; this.fresh = true; }

  /** The hole that stays, and everybody who held one, whoever held longest first. */
  get leftOver(): { p: number; who: [id: string, name: string][] } | null {
    const s = this.stretches.filter((q) => q.done !== undefined).sort((x, y) => y.done! - x.done!)[0];
    return s ? { p: s.last!, who: [...this.helpers].filter(([, h]) => h.beats > 0).sort((x, y) => y[1].beats - x[1].beats).map(([id, h]) => [id, h.name]) } : null;
  }
}
/** A few spare logs beside the plug, for whoever would rather chew than sit. */
export const SPARE = (() => { const a = -19.4 / 40, at = damPoint(a, 36.7); return [at[0], groundHeight(at[0], at[2]), at[2]] as P3; })();
/** Eight lamps on the rail above each stretch, one for each beat. */
export const LAMPS: readonly P3[] = [[-22, -8], [18, 33], [35.5, 49.5], [19.5, 37.5], [-50, -34]].flatMap(([from, to], s) => Array.from({ length: 8 }, (_, i) => damPoint((from! + ((to! - from!) * i) / 7) / 40, s === 3 ? 44.5 : 41.05, DAM.crest + (s === 3 ? 2.2 : 1.45))));
