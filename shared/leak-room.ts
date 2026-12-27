// The Leak in one room: when it starts, who is told, and what is left of it afterwards. The rules themselves are in leak.ts.
// What it keeps is one small private row for all rooms together, so a restart in the middle costs nobody their holes.
import { bellAt } from './bell.ts';
import { BEAT_MS, HOLES, LEAK, LeakSim, PLUG, shotFrom } from './leak.ts';
import type { Beaver, Deed, Ending, Hole, SavedLeak, Stretch } from './leak.ts';
import { readLog } from './log.ts';
import type { Person } from './protocol.ts';
import type { Throw } from './slings.ts';

/** An event that is running. `t0` is its beat 0 on the town's clock, in milliseconds. */
export interface LeakView { id: number; t0: number; why: 'bell' | 'pull'; by?: string; holes: Hole[]; stretches: Stretch[]; beavers: number }
/** The hole that was left open, with the names of whoever held the others. */
export interface LeftOpen { p: number; names: string[]; more: number; plonk?: true; at: number }
export type LeakAction = { do: 'pull' | 'up' } | { do: 'sit' | 'hat'; p: number } | { do: 'log'; p: number; log: import('./log.ts').LogShape };
/** Everything there is to know, every time, so nobody ever has to remember. `flood` and `rest` are until when, `did` is what has just happened, and `end` how it ended. */
export interface LeakNews { t: 'leak'; on: LeakView | null; left: LeftOpen | null; flood: number; rest: number; did?: Deed[]; end?: Ending }

const WORDS = {
  far: 'You are too far from that hole.', gone: 'That hole is closed again.', taken: 'Somebody has that one already.', blowing: 'Nobody can hold that one now. Stand in front of it.',
  bare: 'You need a hat on your head for that.', wet: 'Your hat needs a moment to dry.', plug: 'Go up to the plug to pull it.', on: 'The dam is leaking already.', none: 'The dam is not leaking.',
  rest: (minutes: number) => `The dam needs a rest. You can pull the plug again in ${minutes === 1 ? 'a minute' : `${minutes} minutes`}.`,
} as const;

interface Kept { used: number; t: number; sim?: SavedLeak; id?: number; why?: 'bell' | 'pull'; by?: string; left?: { p: number; who: [id: string, name: string][]; plonk?: true; at: number }; flood?: number; rest?: number; bell?: number }
const ROW = 'leaks', ROOMS = 12;
interface Rows { privateGet?(key: string): string | null; privateSet?(key: string, value: string | null): void }
function rows(store: Rows): Record<string, Kept> { try { return JSON.parse(store.privateGet?.(ROW) ?? '{}') as Record<string, Kept>; } catch { return {}; } }
/** Somebody is forgotten: their name comes off every plank, also in rooms that are asleep. */
export function forgetLeaks(store: Rows, id: string): void {
  const all = rows(store);
  let found = false;
  for (const k of Object.values(all)) {
    if (k.left?.who.some(([q]) => q === id)) { k.left.who = k.left.who.filter(([q]) => q !== id); found = true; }
    if (k.sim && (k.sim.helpers.some(([q]) => q === id) || k.sim.holes.some((h) => h.by === id))) { k.sim.helpers = k.sim.helpers.filter(([q]) => q !== id); for (const h of k.sim.holes) if (h.by === id) h.by = ''; found = true; }
  }
  if (found) store.privateSet?.(ROW, JSON.stringify(all));
}

export interface LeakHost {
  id: string; store: Rows; zero: number; now: number;
  people(): Iterable<Person>;
  everyone(m: LeakNews): void;
  tell(person: string, m: LeakNews): void;
  wrote(): void;
}

export class LeakRoom {
  private readonly host: LeakHost;
  private kept: Kept;
  private sim: LeakSim | null = null;
  private t0 = 0;
  private lookAt = 0;
  private saveAt = 0;
  private dirty = false;
  private readonly opened: number;
  private readonly flying = new Map<string, { q: Throw; at: number }>();

  constructor(host: LeakHost) {
    this.host = host; this.opened = host.now;
    this.kept = rows(host.store)[host.id] ?? { used: 0, t: 0 };
    if (!this.kept.sim) return;
    // It goes on where it stopped. The time the town was away is not counted against anybody, unless that was long ago.
    if (host.now - this.kept.t < 20 * 60_000) { this.sim = LeakSim.load(this.kept.sim); this.t0 = this.grid(host.now) - this.sim.beat * BEAT_MS; }
    else delete this.kept.sim;
  }
  /** The next whole beat of the pond, so the dam counts in time with everything else. */
  private grid(now: number): number { return this.host.zero + Math.ceil((now - this.host.zero) / BEAT_MS) * BEAT_MS; }
  get running(): boolean { return this.sim !== null; }

  private folk(): Beaver[] {
    const out: Beaver[] = [];
    // Only beavers with somebody behind them. An AI friend has no body here, and somebody asleep holds nothing.
    for (const p of this.host.people()) if (!p.place && !p.naps && p.mode !== 'hold' && p.mode !== 'ride') out.push({ id: p.id, name: p.name, at: p.at, hat: !!p.coat.hat });
    return out;
  }
  private news(did?: Deed[], end?: Ending): LeakNews {
    const { kept, sim } = this, left = kept.left;
    return {
      t: 'leak', flood: kept.flood ?? 0, rest: kept.rest ?? 0, ...(did?.length ? { did } : {}), ...(end ? { end } : {}),
      on: sim ? { id: kept.id ?? 0, t0: this.t0, why: kept.why ?? 'pull', ...(kept.by ? { by: kept.by } : {}), holes: sim.holes.map((h) => ({ ...h })), stretches: sim.stretches.map((s) => ({ ...s })), beavers: sim.beavers } : null,
      left: left ? { p: left.p, names: left.who.slice(0, LEAK.names).map(([, name]) => name), more: Math.max(0, left.who.length - LEAK.names), ...(left.plonk ? { plonk: true as const } : {}), at: left.at } : null,
    };
  }
  private save(now: number): void {
    this.dirty = false; this.saveAt = now + 5000;
    if (!this.host.store.privateSet) return;
    const all = rows(this.host.store);
    if (this.sim) this.kept.sim = this.sim.save(); else delete this.kept.sim;
    all[this.host.id] = { ...this.kept, used: now, t: now };
    const old = Object.entries(all).sort((a, b) => b[1].used - a[1].used).slice(ROOMS);
    for (const [id] of old) if (id !== 'town' && id !== 'alone') delete all[id];
    try { this.host.store.privateSet(ROW, JSON.stringify(all)); this.host.wrote(); } catch (error) { console.error(error); }
  }

  join(person: string): void { if (this.sim || this.kept.left || (this.kept.flood ?? 0) > this.host.now || this.kept.rest) this.host.tell(person, this.news()); }
  leave(person: string): void { this.flying.delete(person); this.sim?.leave(person); }
  erase(person: string): void {
    this.leave(person);
    this.sim?.erase(person);
    const { left } = this.kept;
    if (left) left.who = left.who.filter(([id]) => id !== person);
    if (this.sim || left) { this.save(this.host.now); this.host.everyone(this.news()); }
  }
  /** The arc somebody is really on, for whoever judges their steps. */
  thrown(person: string, now: number): { q: Throw; at: number } | null { const f = this.flying.get(person); return f && now - f.at < 9000 ? f : null; }

  start(why: 'bell' | 'pull', now: number, by?: string): void {
    this.sim = new LeakSim(); this.t0 = this.grid(now); this.lookAt = 0;
    Object.assign(this.kept, { id: (this.kept.id ?? 0) + 1, why, rest: now + LEAK.restMs, flood: 0 });
    if (by) this.kept.by = by; else delete this.kept.by;
    this.save(now); this.host.everyone(this.news());
  }

  act(p: Person, m: Record<string, unknown>, now: number): string | null {
    this.host.now = now;
    if (p.place) return WORDS.far;
    if (m.do === 'pull') {
      if (this.sim) return WORDS.on;
      const [x, , z] = PLUG.stand, rest = (this.kept.rest ?? 0) - now;
      if (Math.hypot(p.at[0] - x, p.at[2] - z) > 4 || Math.abs(p.at[1] - PLUG.stand[1]) > 2) return WORDS.plug;
      if (rest > 0) return WORDS.rest(Math.ceil(rest / 60_000));
      this.start('pull', now, p.id);
      return null;
    }
    const { sim } = this;
    if (!sim) return WORDS.none;
    if (m.do === 'up') { sim.up(p.id); this.pass(now); return null; }
    const n = typeof m.p === 'number' && Number.isInteger(m.p) && HOLES[m.p] ? m.p : null;
    if (n === null) return WORDS.gone;
    const me: Beaver = { id: p.id, name: p.name, at: p.at, hat: !!p.coat.hat }, log = m.do === 'log' ? readLog(m.log) : null;
    if (m.do === 'log' && !log) return 'That is not a log.';
    const why = p.naps ? 'gone' : m.do === 'sit' ? sim.sit(me, n) : m.do === 'hat' ? sim.hat(me, n) : log ? sim.log(me, n, log) : 'gone';
    this.pass(now);
    return why ? WORDS[why as keyof Omit<typeof WORDS, 'rest'>] ?? WORDS.gone : null;
  }

  /** Tell everybody, if there is anything to tell. */
  private pass(now: number): void {
    const { sim } = this;
    if (!sim) return;
    const did = sim.take();
    if (!sim.fresh && !did.length) return;
    sim.fresh = false; this.dirty = true;
    for (const d of did) if (d.d === 'shot') d.who.forEach((id, i) => { this.flying.set(id, { q: shotFrom(HOLES[d.p]!, d.n * 5 + i), at: now }); });
    this.host.everyone(this.news(did));
  }

  tick(now: number): void {
    this.host.now = now;
    if (!this.sim) { this.bell(now); if (this.kept.flood && now >= this.kept.flood) { this.kept.flood = 0; this.save(now); this.host.everyone(this.news()); } return; }
    if (now < this.lookAt) return;
    this.lookAt = now + 120;
    const { sim } = this, folk = this.folk();
    sim.watch(folk);
    let due = Math.floor((now - this.t0) / BEAT_MS);
    // The town was held up for a while. The dam waits for it instead of catching up.
    if (due - sim.beat > 8) { this.t0 += (due - sim.beat - 1) * BEAT_MS; due = sim.beat + 1; sim.fresh = true; }
    const alone = folk.filter((b) => Math.hypot(b.at[0], b.at[2]) < 75).length <= 1;
    while (sim.beat < due && !sim.ended) sim.tick(folk, alone);
    const how = sim.ended;
    this.pass(now);
    if (how) this.settle(how, now);
    else if (this.dirty && now >= this.saveAt) this.save(now);
  }
  /** The Dusk Bell starts it, for whoever is about when it rings or comes just after. */
  private bell(now: number): void {
    const { start } = bellAt(now);
    if (start <= this.opened || now - start > 3 * 60_000 || this.kept.bell === start || !this.folk().length) return;
    this.kept.bell = start;
    this.start('bell', now);
  }
  private settle(how: Ending, now: number): void {
    const left = this.sim!.leftOver;
    if (how === 'open' && left) this.kept.left = { p: left.p, who: left.who, ...(left.who.length === 1 && this.sim!.hadPlonk ? { plonk: true as const } : {}), at: now };
    if (how === 'flood') { delete this.kept.left; this.kept.flood = now + LEAK.floodMs; }
    this.sim = null;
    this.save(now); this.host.everyone(this.news(undefined, how));
  }
  /** Before the lights go out. */
  close(now: number): void { if (this.sim) this.save(now); }
}
