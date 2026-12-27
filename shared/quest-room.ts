// How the room judges quests: from where somebody is, how they move and what their tail did. One of these belongs to the whole town, so there is
// one sofa for everybody. Nobody is watched until their own page says that it can draw what happens.
import { readLog, humOf } from './log.ts';
import { groundHeight } from './plan.ts';
import type { P3 } from './plan.ts';
import type { Mode } from './protocol.ts';
import { ARMS, ahead, arc, freshProp, flight, gustAt, hops, moved, propAt, settle, silly, slapSpeed, slosh, sofaRide, under, viewOf, wayAt, wayLength, roadBeside } from './props.ts';
import type { Helper, Mark, Prop, PropRule, PropView, Slosh, Under } from './props.ts';
import { FIRES, LAMP, nameOfProp, nextDawn, OARS_AT, OWN, ownPropId, ownRule, PROPS, ROOF_DOOR, SPRINGS } from './prop-list.ts';
import { accept, aimOf, BEAT, beside, blank, cluesIn, drop, fogCell, further, gap, here, judge, learn, lightUp, newLog, readLogRow, readQuest, seenIn } from './quest.ts';
import type { Did, Memory, Miss, PropSeen, Quest, QuestLog, Seen, Step } from './quest.ts';
import { FAR_PLACES } from './far-places.ts';
import { FOOTING, ROOM } from './far-solids.ts';
import { slingNear, THROWS } from './slings.ts';
import { inTown } from './plan.ts';
import { Walk } from './walk.ts';
import { zoneAt } from './wilds.ts';
import { VISITS } from './quest-visits.ts';
import type { Visit } from './quest-visits.ts';

// ---------------------------------------------------------------- what is said

export type QuestAct =
  | { do: 'hello' }
  | { do: 'accept' | 'drop'; id: string }
  | { do: 'follow' | 'wear' | 'saying'; id: string | null }
  | { do: 'know'; id: string }
  | { do: 'take' | 'sit' | 'ride'; what: string }
  | { do: 'put' | 'up' | 'press' }
  /** The tail came down. `what`: on this thing, that way. `ago`: how long ago, in milliseconds, because a rhythm must not depend on the line. */
  | { do: 'slap'; what?: string; yaw: number; power: number; ago?: number }
  | { do: 'fit'; log: import('./log.ts').LogShape }
  | { do: 'look'; yaw: number; pitch: number }
  | { do: 'log'; end: boolean };

export interface MarkView { name: string; until?: number; n?: number }
export interface WorldView {
  /** Who finished each quest last, for the sign it left. */
  marks: Record<string, MarkView>;
  /** Until when each fire burns. */
  fires: number[];
  lamp: { name: string; until: number } | null;
  /** The rhythm that waits, and who left it. */
  knock: { beats: number[]; name: string }; echo: { beats: number[]; name: string };
  /** The third plank is open until then. */
  door: number;
  /** Logs ridden into the Old Dam, and whose they are. The lake began to rise at `lake`. */
  dam: string[]; lake: number | null;
}
export type Oops = 'spill' | 'spring' | 'out' | 'gust' | 'lit' | 'fire' | 'melt' | 'race' | 'far' | 'wet' | 'back' | 'bump' | 'pudding' | 'over' | 'snore' | 'heavy';
export type QuestNews =
  | { k: 'book'; log: QuestLog; world: WorldView; props: PropView[]; now: number }
  | { k: 'log'; log: QuestLog }
  | { k: 'props'; props: PropView[] }
  | { k: 'world'; world: WorldView }
  | { k: 'now'; id: string; s: number; n?: number; say: 'n' | 'open' | 'step' | 'done' | 'missed' | 'nearly' | 'aside'; miss?: Miss; with?: string }
  /** Somebody near you is at it, and how far. */
  | { k: 'also'; who: string; id: string; s: number; n: number }
  | { k: 'know'; id: string }
  | { k: 'scene'; what: 'ending' | 'below' | 'lake'; at: number; name: string }
  | { k: 'oops'; what: Oops; id: string; who?: string };

export interface Rows { privateGet?(key: string): string | null; privateSet?(key: string, value: string | null): void }
/** What a room lets the quests see of itself. */
export interface Host {
  send(news: QuestNews): void; folk(): P3[]; pause(folk: number, seconds: number): void;
  /** The friends' room somebody is in, or null in the open town. Whoever is in one is nobody's business outside it. */
  room?: string | null;
  /** Which home they play from, scrambled, or nothing where nobody knows. */
  house?(): string;
  /** Has the town written this beaver down? And please do, because they finished something. False when it cannot. */
  known?(): boolean; remember?(): boolean;
}
/** The town's paper. Quests may use some of it, never so much that nobody can build any more. */
export interface Paper { room(now: number): boolean; wrote(): void }

// ---------------------------------------------------------------- the book

/** Every quest there is. The files are read once, by whoever starts the town, and by the page that draws it. */
export const BOOK = new Map<string, Quest>();
export function openBook(files: readonly unknown[]): string[] {
  const why: string[] = [];
  for (const raw of files) { const r = readQuest(raw); if (r.ok) BOOK.set(r.quest.id, r.quest); else why.push(...r.why); }
  return why;
}

// ---------------------------------------------------------------- the room's side

interface Named { by: string; name: string; at: number; until?: number; n?: number; room?: string }
interface Row { v: 1; props: Record<string, { at: P3; yaw: number; helped: Helper[] }>; marks: Record<string, Named>; fires: number[]; lamp: Named | null; knock: (Named & { beats: number[] }) | null; echo: (Named & { beats: number[] }) | null; dam: { by: string; name: string; at: number; room?: string }[]; lake: number | null; /** How many logs came from each home today. */ today?: { day: number; from: Record<string, number> } }
const newRow = (): Row => ({ v: 1, props: {}, marks: {}, fires: [], lamp: null, knock: null, echo: null, dam: [], lake: null });
/** Old Plonk knocked first. He says so. */
const PLONKS = { knock: { beats: [0, 1, 3], name: 'Old Plonk' }, echo: { beats: [0, 1, 2, 3], name: 'nobody yet' } };
export const DAM_LOGS = 52, LOGS_A_DAY = 3, LOGS_A_HOUSE = 9;
/** A notebook and the valley are each written at most this often, and one home may fill so many pages in a day. */
/** An open quest is worth a page of its own now and then, for people the town already writes about: a restart takes everything that is only in memory. */
const OPEN_MS = 240_000;
export const PAGE_MS = 60_000, PAGES_A_HOUSE = 2000;
/** What somebody from a friends' room is called outside it. */
const SOMEBODY = 'a beaver';
/** The lake takes ten minutes to come back. */
export const LAKE_RISE = 10 * 60_000;
export const lakeFill = (since: number | null, now: number): number => (since === null ? 0 : Math.min(1, Math.max(0, (now - since) / LAKE_RISE)));

const AIR: ReadonlySet<Mode> = new Set<Mode>(['air', 'flail', 'glide', 'fling', 'flop', 'nest']), COVER: ReadonlySet<Mode> = new Set<Mode>(['rear', 'sit', 'lie', 'slap']);
/** How far away somebody may be and still be told that you are at it. */
const NEARBY = 90, TOGETHER = 32;

export interface Watcher {
  id: string; name: string; host: Host;
  /** `owed`: they finished something, so it has to be written, and `kept` says when it last was. */
  log: QuestLog; dirty: boolean; owed: boolean; kept: number;
  mem: Map<string, Memory>;
  at: P3; yaw: number; mode: Mode; then: number; stirred: number; speed: number; joined: number;
  top: number | null; flopped: number; fast: number;
  look: [number, number] | null;
  hands: string[]; seat: string | null;
  slosh: Slosh; blown: number; told: number; saw: number; cell: number | null;
  landed: number; rides: number;
}

const sameRoom = (a: Watcher, b: Watcher): boolean => (a.host.room ?? null) === (b.host.room ?? null);
/** May this one hear about that one? Everybody in the open town may be heard of; friends only among friends. */
const mayMeet = (who: Watcher, w: Watcher): boolean => !who.host.room || sameRoom(who, w);

export class Quests {
  private readonly rows: Rows;
  private readonly paper: Paper;
  /** Notebooks of people who have gone, which are not written: nothing in them lasts, or there was no room. Kept in mind for whoever comes straight back. */
  private readonly late = new Map<string, Watcher>();
  private sweepAt = 0;
  private pages = { day: -1, from: new Map<string, number>() };
  private wroteAt = -Infinity;
  private due = false;
  readonly props = new Map<string, Prop>();
  readonly people = new Map<string, Watcher>();
  readonly visits: Visit[];
  world: Row = newRow();
  door = 0;
  private readonly walk = new Walk(groundHeight);
  readonly under: Under;
  private loaded = false;
  private dirty = 0;
  private news = new Map<string, true>();
  private worldNews = false;
  private last = 0;
  readonly random: () => number;

  constructor(rows: Rows, paper: Paper = { room: () => true, wrote() {} }, random: () => number = Math.random) {
    this.rows = rows; this.paper = paper; this.random = random; this.under = under(this.walk);
    this.visits = VISITS.map((V) => new V(this));
  }

  /** Nothing is read or built until somebody comes who can see it. */
  private wake(now: number): void {
    if (this.loaded) return;
    this.loaded = true;
    for (const { decks, solids } of Object.values(FOOTING)) this.walk.add(decks, solids);
    try { const kept = JSON.parse(this.rows.privateGet?.('quests:world') ?? 'null') as Row | null; if (kept?.v === 1) this.world = { ...newRow(), ...kept }; } catch { /* a fresh valley */ }
    const add = (id: string, rule: PropRule) => {
      const p = freshProp(id, rule, now), kept = this.world.props[id];
      if (kept && Array.isArray(kept.at) && kept.at.every(Number.isFinite)) { p.now = { s: 'rest', at: kept.at, yaw: kept.yaw, since: now }; p.helped = kept.helped ?? []; }
      this.props.set(id, p);
    };
    for (const [id, rule] of Object.entries(PROPS)) add(id, rule);
    for (const q of BOOK.values()) for (const [name, own] of Object.entries(q.props ?? {})) add(ownPropId(q.id, name), ownRule(own));
  }

  // ------------------------------------------------------------ people

  has(id: string): boolean { return this.people.has(id); }
  private open(id: string, name: string, at: P3, yaw: number, mode: Mode, host: Host, now: number): void {
    this.wake(now);
    const was = this.people.get(id), late = this.late.get(id);
    this.late.delete(id);
    const w: Watcher = was ?? {
      id, name, host, log: late?.log ?? readLogRow(this.rows.privateGet?.(`quest:${id}`) ?? null), dirty: !!late, owed: !!late?.owed, kept: -Infinity, mem: new Map(), at, yaw, mode, then: now, stirred: now, speed: 0, joined: now, top: null, flopped: 0, fast: 0,
      look: null, hands: [], seat: null, slosh: { swing: 0, level: 1 }, blown: 0, told: 0, saw: 0, cell: null, landed: 0, rides: 0,
    };
    w.host = host; w.name = name;
    this.people.set(id, w);
    // A quest that is no longer in the book is quietly taken off the list.
    for (const k of Object.keys(w.log.on)) { const q = BOOK.get(k); if (!q || w.log.on[k]!.s >= q.steps.length) drop(w.log, k); }
    host.send({ k: 'book', log: w.log, world: this.view(host.room), props: this.viewsFor(this.props.values(), host.room), now });
  }
  leave(id: string, now: number): void {
    const w = this.people.get(id);
    if (!w) return;
    this.letGo(w, now); this.standUp(w);
    for (const v of this.visits) v.left?.(w, now);
    for (const [k, p] of this.props) if (p.rule.own && p.by === id) this.vanish(k);
    this.people.delete(id);
    if (!w.dirty || this.keep(w, now)) return;
    this.late.set(id, w);
    if (this.late.size > 400) this.late.delete(this.late.keys().next().value!);
  }
  /** Pages that had to wait, for people who have gone since. */
  private catchUp(now: number): void { for (const [id, w] of this.late) if (this.keep(w, now)) this.late.delete(id); }
  /** They sail away. The valley's things stay in the valley. */
  putDown(id: string, now: number): void { const w = this.people.get(id); if (w) { this.letGo(w, now); this.standUp(w); } }
  /** Write a notebook down, for somebody the town knows or who has just finished something. False when it has to wait. */
  private keep(w: Watcher, now: number): boolean {
    const { host } = w;
    if (!(w.owed || (host.known?.() ?? true)) || !this.paper.room(now)) return false;
    const day = Math.floor(now / 86_400_000), house = host.house?.() ?? '', n = this.pages.from.get(house) ?? 0;
    if (this.pages.day !== day) this.pages = { day, from: new Map() }; else if (house && n >= PAGES_A_HOUSE) return false;
    if (!(host.remember?.() ?? true)) return false;
    // Also after a mishap: once a minute is often enough to try again.
    w.kept = now;
    try { this.rows.privateSet?.(`quest:${w.id}`, JSON.stringify(w.log)); } catch (error) { console.error(error); return false; }
    w.dirty = w.owed = false;
    if (house) this.pages.from.set(house, (this.pages.from.get(house) ?? 0) + 1);
    this.paper.wrote();
    return true;
  }
  /** Written when something is finished, once a minute at most, and otherwise only when somebody leaves. */
  private noted(w: Watcher, write = false): void {
    w.dirty = true; w.owed ||= write;
    if (write && this.last - w.kept >= PAGE_MS) this.keep(w, this.last);
    w.host.send({ k: 'log', log: w.log });
  }
  logOf(id: string): QuestLog { return this.people.get(id)?.log ?? this.late.get(id)?.log ?? readLogRow(this.rows.privateGet?.(`quest:${id}`) ?? null); }
  /** The one line people say about somebody, if they show one. */
  saying(id: string): string | null { const s = this.people.get(id)?.log.saying; return (s && BOOK.get(s)?.gives.saying) || null; }

  /** Everything about somebody goes: their notebook, and their name wherever it was carved. */
  forget(id: string): void {
    this.leave(id, Date.now());
    this.late.delete(id);
    this.rows.privateSet?.(`quest:${id}`, null);
    if (!this.loaded) { try { const kept = JSON.parse(this.rows.privateGet?.('quests:world') ?? 'null') as Row | null; if (!kept) return; this.world = { ...newRow(), ...kept }; } catch { return; } }
    const gone = SOMEBODY, w = this.world;
    for (const p of Object.values(w.props)) p.helped = p.helped.filter((h) => h.id !== id);
    for (const p of this.props.values()) { const n = p.helped.length; p.helped = p.helped.filter((h) => h.id !== id); if (p.helped.length !== n) this.news.set(p.id, true); }
    for (const m of [...Object.values(w.marks), w.lamp, w.knock, w.echo, ...w.dam]) if (m?.by === id) { m.by = ''; m.name = gone; }
    this.worldNews = true;
    this.write(this.last, true);
  }

  // ------------------------------------------------------------ what everybody shares

  view(room: string | null = null): WorldView {
    const { marks, fires, lamp, knock, echo, dam, lake } = this.world, called = (m: { name: string; room?: string }): string => (!m.room || m.room === room ? m.name : SOMEBODY);
    return {
      marks: Object.fromEntries(Object.entries(marks).map(([k, m]) => [k, { name: called(m), ...(m.until ? { until: m.until } : {}), ...(m.n ? { n: m.n } : {}) }])), fires, lamp: lamp && { name: called(lamp), until: lamp.until! },
      knock: knock ? { beats: knock.beats, name: called(knock) } : PLONKS.knock, echo: echo ? { beats: echo.beats, name: called(echo) } : PLONKS.echo, door: this.door, dam: dam.map(called), lake,
    };
  }
  /** Who did it, for everybody to read. From a friends' room only the friends may. */
  signed(w: Watcher, now: number): Named { return { by: w.id, name: w.name, at: now, ...(w.host.room ? { room: w.host.room } : {}) }; }
  /** Things as somebody in this room may know them. Whoever is in a friends' room is nobody, outside it. */
  private viewsFor(props: Iterable<Prop>, room: string | null = null): PropView[] {
    const mayKnow = (id: string): boolean => { const w = this.people.get(id); return !!w && (!w.host.room || w.host.room === room); };
    return [...props].flatMap((p) => {
      // A torch or a lump of clay goes by the name of whoever has it, so all of it stays inside.
      if (p.rule.own && p.by && !mayKnow(p.by)) return [];
      const v = viewOf(p), s = v.now;
      const now = s.s === 'rest' ? s : s.s === 'go' ? { ...s, by: mayKnow(s.by) ? s.by : '' } : { ...s, by: mayKnow(s.by) ? s.by : '', ...(s.two ? { two: mayKnow(s.two) ? s.two : '' } : {}) };
      return [{ ...v, now, riders: v.riders.filter(mayKnow), helped: p.helped.map((h) => (!h.room || h.room === room ? h.name : SOMEBODY)) }];
    });
  }
  /** Something everybody can see is different. It is written soon, and never more than once a minute. */
  changed(lasting = true): void { this.worldNews = true; if (lasting) { this.due = true; this.dirty ||= this.last; this.writeSoon(this.last); } }
  private writeSoon(now: number): void { if (this.dirty && (this.due || now - this.dirty > 20_000) && now - this.wroteAt >= PAGE_MS) this.write(now); }
  /** `must`: somebody wants to be forgotten, and that never waits. */
  private write(now: number, must = false): void {
    if (!must && !this.paper.room(now)) return;
    this.dirty = 0; this.due = false; this.wroteAt = now;
    if (this.world.today && this.world.today.day !== Math.floor(now / 86_400_000)) delete this.world.today;
    for (const p of this.props.values()) if (!p.rule.own && p.now.s === 'rest' && (p.helped.length || moved([[0, ...p.rule.home], [1, ...p.now.at]]) > 0.3)) this.world.props[p.id] = { at: p.now.at, yaw: p.now.yaw, helped: p.helped }; else if (p.now.s === 'rest') delete this.world.props[p.id];
    try { this.rows.privateSet?.('quests:world', JSON.stringify(this.world)); this.paper.wrote(); } catch (error) { console.error(error); this.dirty = now; this.due = true; }
  }
  touch(p: Prop): void { this.news.set(p.id, true); }
  /** For everybody, in the words that their own room may hear. */
  all(news: (room: string | null) => QuestNews | null): void {
    const said = new Map<string | null, QuestNews | null>();
    for (const w of this.people.values()) { const room = w.host.room ?? null; if (!said.has(room)) said.set(room, news(room)); const n = said.get(room); if (n) w.host.send(n); }
  }
  /** `who`: this is about somebody, so it stays among people who may know them. */
  near(at: P3, r: number, news: QuestNews, who?: Watcher, but?: string): void { for (const w of this.people.values()) if (w.id !== but && (!who || mayMeet(who, w)) && Math.hypot(w.at[0] - at[0], w.at[2] - at[2]) < r) w.host.send(news); }

  // ------------------------------------------------------------ things

  posOf = (id: string): { at: P3; yaw: number } | null => { const w = this.people.get(id); return w ? { at: w.at, yaw: w.yaw } : null; };
  at(p: Prop, now: number): P3 {
    if (p.now.s === 'held' && p.rule.carry?.how === 'follow') return p.now.at;
    if (p.now.s === 'held' && p.rule.carry?.how === 'push' && !p.now.two) { const h = this.posOf(p.now.by); return h ? ahead(h.at, h.yaw) : p.now.at; }
    return propAt(p.now, now, this.posOf);
  }
  private seenBy(w: Watcher, id: string, now: number): PropSeen | null {
    const p = this.props.get(id);
    if (!p) return null;
    const s = p.now;
    return { at: this.at(p, now), level: p.rule.kind === 'bowl' && s.s === 'held' ? this.people.get(s.by)?.slosh.level ?? p.level : p.level, inside: !!p.inside, held: s.s === 'held', mine: s.s === 'held' && (s.by === w.id || s.two === w.id), resting: s.s === 'rest', calm: s.s !== 'go' };
  }
  private helped(p: Prop, w: Watcher): void {
    p.touched = this.last;
    if (p.rule.kind !== 'sofa') return;
    p.helped = [...p.helped.filter((h) => h.id !== w.id), { id: w.id, name: w.name, ...(w.host.room ? { room: w.host.room } : {}) }].slice(-40);
  }
  vanish(id: string): void { const p = this.props.get(id); if (!p) return; this.props.delete(id); this.all((room) => { const [v] = this.viewsFor([p], room); return v ? { k: 'props', props: [{ ...v, gone: true }] } : null; }); for (const w of this.people.values()) w.hands = w.hands.filter((h) => h !== id); }
  /** Everything out of somebody's paws. It stays where it is, or slides until it can. */
  letGo(w: Watcher, now: number, only?: string): void {
    for (const id of [...w.hands]) {
      if (only && id !== only) continue;
      const p = this.props.get(id);
      w.hands = w.hands.filter((h) => h !== id);
      if (!p || p.now.s !== 'held') continue;
      const s = p.now;
      if (s.two) { const other = s.by === w.id ? s.two : s.by; p.now = { s: 'held', by: other, at: s.at, yaw: s.yaw, since: now }; this.touch(p); continue; }
      let at = this.at(p, now);
      if (p.rule.carry?.how === 'arms') at = ahead(w.at, w.yaw, 0.8);
      if (p.rule.kind === 'bowl') p.level = w.slosh.level;
      this.rest(p, at, w.yaw, w.id, now);
    }
  }
  /** Let it stay here, if it can stay here. */
  rest(p: Prop, at: P3, yaw: number, by: string, now: number): void {
    const q = p.rule.carry?.how === 'follow' ? { way: [[0, ...at]] as Mark[], wet: false } : settle(at, this.under, p.rule.kind === 'sofa');
    p.touched = now;
    // A nest of moss does not ask who sits in it.
    const nest = p.rule.kind === 'sofa' || p.rule.kind === 'thing' ? slingNear(at[0], at[2], 2.2) : null;
    if (nest) { const n = 24, way: Mark[] = Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [Math.round(u * nest.time * 1000), nest.from[0] + (nest.to[0] - nest.from[0]) * u, nest.from[1] + (nest.to[1] - nest.from[1]) * u + 4 * nest.high * u * (1 - u), nest.from[2] + (nest.to[2] - nest.from[2]) * u]; }); p.now = { s: 'go', how: 'sling', t0: now, way, yaw: nest.yaw, by, since: now }; }
    else if (moved(q.way) > 0.5) p.now = { s: 'go', how: 'slide', t0: now, way: q.way, yaw, by, since: now };
    else p.now = { s: 'rest', at: [q.way.at(-1)![1], q.way.at(-1)![2], q.way.at(-1)![3]], yaw, since: now };
    this.dirty ||= now;
    this.touch(p);
  }
  send(p: Prop, way: Mark[], how: 'fly' | 'slide' | 'float' | 'sling' | 'ride' | 'back', yaw: number, by: string, now: number): void { p.now = { s: 'go', how, t0: now, way, yaw, by, since: now }; p.touched = now; this.touch(p); }
  standUp(w: Watcher): void { const p = w.seat ? this.props.get(w.seat) : null; w.seat = null; if (p) { p.riders = p.riders.filter((r) => r !== w.id); this.touch(p); } }
  goHome(p: Prop, now: number): void {
    const from = this.at(p, now), far = gap(from, p.rule.home);
    delete p.inside; p.level = 1;
    if (far < 0.4) { p.now = { s: 'rest', at: [...p.rule.home], yaw: p.rule.yaw, since: now }; this.touch(p); return; }
    // Close by it hops. From further away it is suddenly back, because somebody was kind when nobody looked.
    if (far < 14) this.send(p, hops(from, p.rule.home, this.under), 'back', p.rule.yaw, '', now);
    else { p.now = { s: 'rest', at: [...p.rule.home], yaw: p.rule.yaw, since: now }; this.touch(p); }
    p.touched = now; this.dirty ||= now;
  }

  /** It has come to the end of its way. */
  private landed(p: Prop, now: number): void {
    const s = p.now;
    if (s.s !== 'go') return;
    const end = s.way.at(-1)!, at: P3 = [end[1], end[2], end[3]], riders = [...p.riders];
    if (s.how === 'ride') for (const r of riders) { const w = this.people.get(r); if (w) { this.standUp(w); this.happened(w, { k: 'rode', what: p.id }, now); } }
    p.now = { s: 'rest', at, yaw: s.yaw, since: now };
    if (this.visits.some((v) => v.landed?.(p, s, now))) { this.touch(p); return; }
    if (p.rule.kind === 'guest' && s.how === 'fly') {
      if (gap(at, ROOF_DOOR.at) < 0.4) { p.inside = true; p.touched = now; }
      else for (const w of this.people.values()) if (w.id === s.by) this.missBy(w, p.id);
    }
    const water = this.under.water(at[0], at[2]);
    if (s.how !== 'back' && water !== null && groundHeight(at[0], at[2]) < water - 0.4) this.near(at, NEARBY, { k: 'oops', what: 'wet', id: p.id });
    this.dirty ||= now;
    this.touch(p);
    for (const w of this.people.values()) this.look(w, now);
  }
  /** Something somebody sent off came down in the wrong place. */
  private missBy(w: Watcher, prop: string): void {
    for (const [id, o] of Object.entries(w.log.on)) {
      const q = BOOK.get(id), step = q?.steps[o.s];
      if (q && step?.do === 'slap' && nameOfProp(q, step.what, w.id) === prop) w.host.send({ k: 'now', id, s: o.s, say: 'missed', miss: (['first', 'second', 'third'] as const)[Math.min(2, o.s)] });
    }
  }

  // ------------------------------------------------------------ what people do

  /** Returns why not, in words for whoever asked, or null. */
  act(id: string, name: string, at: P3, yaw: number, mode: Mode, m: Record<string, unknown>, now: number, host: Host): string | null {
    this.last = now;
    if (m.do === 'hello') { this.open(id, name, at, yaw, mode, host, now); return null; }
    const w = this.people.get(id), str = (v: unknown): string => (typeof v === 'string' && v.length < 90 ? v : ''), num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && v >= lo && v <= hi ? v : null);
    if (!w) return null;
    w.name = name;
    for (const v of this.visits) { const said = v.act?.(w, m, now); if (said !== undefined) return said; }
    const quest = BOOK.get(str(m.id));
    switch (m.do) {
      case 'accept': {
        if (!quest) return 'Nobody asks for that.';
        if (quest.needs && cluesIn(w.log) < quest.needs) return `You know ${cluesIn(w.log)} of the ${quest.needs} things you need for that.`;
        const aside = accept(w.log, quest.id, now);
        w.mem.set(quest.id, blank(w.log.on[quest.id]!.n));
        this.freshen(quest, w, now);
        this.noted(w);
        w.host.send({ k: 'now', id: quest.id, s: w.log.on[quest.id]!.s, say: 'open', n: w.log.on[quest.id]!.n ?? 0 });
        if (aside) w.host.send({ k: 'now', id: aside, s: w.log.on[aside]!.s, say: 'aside' });
        this.look(w, now);
        return null;
      }
      case 'drop': if (quest) { drop(w.log, quest.id); w.mem.delete(quest.id); this.noted(w); } return null;
      case 'follow': { const k = str(m.id); if (k && !Object.hasOwn(w.log.on, k)) return null; w.log.follow = k || null; if (k) delete w.log.on[k]!.aside; this.noted(w); return null; }
      case 'wear': case 'saying': { const k = str(m.id); if (k && !Object.hasOwn(w.log.done, k)) return 'That is not in your pocket.'; w.log[m.do] = k || null; this.noted(w); return null; }
      case 'know': return this.know(w, str(m.id), now);
      case 'take': return this.take(w, str(m.what), now);
      case 'put': this.letGo(w, now); return null;
      case 'press': {
        const had = this.props.get(`clay-${w.id}`);
        // Once you have a lump of it, your teeth are always with you.
        if (w.mode === 'swim') return 'Not in the water. Get dry first.';
        if (had || beside(w.at, here('wet-clay/giver'), 6)) this.make(w, 'clay', now); else return null;
        this.happened(w, { k: 'press' }, now); return null;
      }
      case 'sit': {
        const p = this.props.get(str(m.what));
        if (!p?.rule.seats || p.now.s === 'held' || (p.now.s === 'go' && p.now.how !== 'slide')) return null;
        if (gap(this.at(p, now), w.at) > 5) return 'Come a little closer to sit down.';
        if (p.riders.length >= p.rule.seats && !p.riders.includes(w.id)) return 'There is no room left on it. Three is a squeeze already.';
        this.letGo(w, now); this.standUp(w);
        w.seat = p.id; p.riders.push(w.id); this.touch(p); return null;
      }
      case 'up': this.standUp(w); return null;
      case 'ride': return this.setOff(w, str(m.what), now);
      case 'fit': { const log = readLog(m.log); if (!log) return 'That log cannot be read.'; this.happened(w, { k: 'fit', hum: humOf(log.cut) }, now); return null; }
      case 'look': { const a = num(m.yaw, -10, 10), b = num(m.pitch, -2, 2); w.look = a === null || b === null ? null : [a, b]; return null; }
      case 'slap': {
        const a = num(m.yaw, -10, 10), power = num(m.power, 0, 2), ago = num(m.ago ?? 0, 0, 3000);
        if (a === null || power === null || ago === null) return null;
        const what = str(m.what);
        if (what) return this.slap(w, what, a, Math.min(1, power), now);
        this.happened(w, { k: 'slap', at: now - ago, power }, now);
        return null;
      }
      default: return null;
    }
  }

  private know(w: Watcher, clue: string, now: number): string | null {
    const night = (now % 2_400_000) / 2_400_000 > 0.4, spots: Record<string, [string, number, boolean]> = { shells: ['shell-bank', 9, true], giant: ['giant-carving', 9, true], drinking: ['echo-step', 11, night] }, s = Object.hasOwn(spots, clue) ? spots[clue] : undefined;
    if (!s || !beside(w.at, here(s[0]), s[1], 7)) return null;
    if (!s[2]) return null;
    if (learn(w.log, clue)) { this.noted(w, true); w.host.send({ k: 'know', id: clue }); }
    return null;
  }

  /** When somebody begins and nobody else is at it, everything stands where it belongs. */
  private freshen(quest: Quest, w: Watcher, now: number): void {
    const others = [...this.people.values()].some((o) => o !== w && o.log.on[quest.id] && !o.log.on[quest.id]!.aside && gap(o.at, here(quest.at)) < 70);
    if (others) return;
    for (const step of quest.steps) for (const what of 'what' in step && step.what ? [step.what].flat() : []) {
      const p = this.props.get(nameOfProp(quest, what as string, w.id));
      if (!p || p.rule.kind === 'sofa' || p.now.s === 'held') continue;
      if (p.inside || (p.rule.kind !== 'bowl' && gap(this.at(p, now), p.rule.home) > 0.5 && now - p.touched > 1500)) this.goHome(p, now);
      p.level = 1;
    }
  }

  make(w: Watcher, kind: 'torch' | 'clay', now: number): void {
    const id = `${kind}-${w.id}`, had = this.props.get(id);
    this.letGo(w, now);
    const p = had ?? freshProp(id, { ...OWN[kind]!, home: [...w.at], yaw: 0 }, now);
    p.level = 1; p.by = w.id; p.now = { s: 'held', by: w.id, at: [...w.at], yaw: w.yaw, since: now };
    this.props.set(id, p); w.hands = [id]; w.blown = 0; this.touch(p);
  }

  private take(w: Watcher, what: string, now: number): string | null {
    if (what === 'torch') {
      const lit = this.fireNear(w.at, 4.5, now);
      if (!lit) return 'That needs a fire that burns.';
      this.make(w, 'torch', now); this.look(w, now); return null;
    }
    const p = this.props.get(what);
    if (!p?.rule.carry || p.inside || p.now.s === 'go') return null;
    if (gap(this.at(p, now), w.at) > p.rule.reach + 2.5) return 'You are too far away to pick that up.';
    if (p.riders.some((r) => r !== w.id)) return 'Somebody is sitting on it.';
    this.standUp(w);
    const s = p.now;
    if (s.s === 'held') {
      if (s.by === w.id || s.two === w.id) return null;
      // They are among friends, where you cannot see them. So there is nobody to walk with.
      const has = this.people.get(s.by);
      if (has && !sameRoom(has, w)) return 'Somebody is using it right now. It will be free again soon.';
      if (p.rule.carry.two && !s.two) { this.letGo(w, now); p.now = { ...s, two: w.id }; w.hands = [p.id]; this.helped(p, w); this.touch(p); return null; }
      return p.rule.carry.how === 'follow' ? null : 'Somebody has it already. Walk with them, it counts for both of you.';
    }
    // Two oars fit under two arms. Everything else is one at a time.
    if (!(p.rule.kind === 'oar' && w.hands.every((h) => this.props.get(h)?.rule.kind === 'oar'))) this.letGo(w, now);
    p.now = { s: 'held', by: w.id, at: this.at(p, now), yaw: w.yaw, since: now }; p.touched = now;
    w.hands.push(p.id);
    if (p.rule.kind === 'bowl') { w.slosh = { swing: 0, level: p.level }; }
    if (p.rule.kind !== 'sofa') p.helped = [];
    this.helped(p, w); this.touch(p); this.look(w, now);
    return null;
  }

  private slap(w: Watcher, what: string, yaw: number, power: number, now: number): string | null {
    const p = this.props.get(what);
    if (!p || p.inside || p.now.s === 'held') return null;
    const from = this.at(p, now);
    if (gap(from, w.at) > p.rule.reach + 2.2) return null;
    if (p.rule.kind === 'bowl') { p.level = Math.max(0.2, p.level - 0.12); this.touch(p); this.near(from, 40, { k: 'oops', what: 'spill', id: p.id }); return null; }
    if (!p.rule.slap) return null;
    if (p.now.s === 'go' && p.now.how !== 'slide') return null;
    // On top of the mountain, with somebody sitting on it, there is only one way it wants to go.
    if (p.rule.kind === 'sofa' && p.riders.length && beside(from, LAMP, 12, 6)) return this.setOff(w, what, now, true);
    const goal = p.rule.kind === 'guest' ? ROOF_DOOR : this.goalFor(w, what), speed = slapSpeed(p.rule, from, yaw, power, goal), f = flight([from[0], from[1] + 0.05, from[2]], speed, this.under, p.rule.slap.light, goal, p.rule.kind === 'sofa');
    this.send(p, f.way, 'fly', yaw, w.id, now); this.helped(p, w);
    return null;
  }
  /** Where the quest somebody is at wants this thing to land. */
  private goalFor(w: Watcher, prop: string): { at: P3; r: number } | null {
    for (const [id, o] of Object.entries(w.log.on)) { const q = BOOK.get(id), s = q?.steps[o.s]; if (q && s?.do === 'slap' && nameOfProp(q, s.what, w.id) === prop) return { at: here(s.to), r: s.near }; }
    return null;
  }
  private setOff(w: Watcher, what: string, now: number, pushed = false): string | null {
    const p = this.props.get(what);
    if (!p || p.rule.kind !== 'sofa' || (!pushed && w.seat !== p.id) || p.now.s === 'held' || (p.now.s === 'go' && p.now.how === 'ride')) return null;
    const at = this.at(p, now);
    if (at[1] < 30 || gap(at, roadBeside(at)) > 16) return 'It only runs from high up on Whitetooth, beside the road.';
    const way = sofaRide(at);
    this.send(p, way, 'ride', p.now.yaw, w.id, now);
    return null;
  }

  // ------------------------------------------------------------ fires

  fireNear(at: P3, r: number, now: number): number | false {
    const i = FIRES.findIndex((f, k) => (f.always || (this.world.fires[k] ?? 0) > now) && beside(f.at, at, r, 4));
    return i < 0 ? false : i + 1;
  }
  private burn(w: Watcher, p: Prop, dt: number, now: number, fell: number): void {
    const out = (why: Oops) => { if (p.level <= 0) return; p.level = 0; this.touch(p); w.host.send({ k: 'oops', what: why, id: p.id }); };
    if (p.level > 0) {
      const gust = gustAt(now, w.at[1], w.at[0], w.at[2]);
      w.blown = gust === 'blows' && !COVER.has(w.mode) ? w.blown + dt : 0;
      if (w.mode === 'swim') out('wet');
      else if (fell > 4.5 || w.mode === 'fling' || w.mode === 'glide' || (w.mode === 'slide' && w.speed > 11)) out('out');
      else if (w.blown > 450) out('gust');
      const i = FIRES.findIndex((f, k) => !f.always && (this.world.fires[k] ?? 0) < now + 60_000 && beside(f.at, w.at, 3.4, 4));
      if (i >= 0 && p.level > 0) { while (this.world.fires.length < FIRES.length) this.world.fires.push(0); this.world.fires[i] = nextDawn(now); this.worldNews = true; this.dirty ||= now; this.near(w.at, NEARBY, { k: 'oops', what: 'fire', id: String(i), who: w.id }, w); }
      return;
    }
    const friend = [...this.props.values()].some((q) => q !== p && q.rule.kind === 'torch' && q.level > 0 && gap(this.at(q, now), w.at) < 2.4);
    if (w.mode !== 'swim' && w.mode !== 'fling' && (friend || this.fireNear(w.at, 3.4, now)) && gustAt(now, w.at[1], w.at[0], w.at[2]) !== 'blows') { p.level = 1; w.blown = 0; this.touch(p); w.host.send({ k: 'oops', what: 'lit', id: p.id }); }
  }

  // ------------------------------------------------------------ every step somebody takes

  moved(id: string, at: P3, yaw: number, mode: Mode, then: number): void {
    const w = this.people.get(id);
    if (!w) return;
    const dt = Math.max(1, then - w.then), d = gap(at, w.at);
    if (d > 0.045) w.stirred = then;
    w.speed = d / (dt / 1000);
    let fell = 0;
    const wasAir = w.top !== null, air = AIR.has(mode) && !(mode === 'flop' && wasAir && Math.abs(at[1] - w.at[1]) < 0.025 && dt > 30);
    if (mode === 'flop' && air) w.flopped = then;
    if (air) w.top = Math.max(w.top ?? w.at[1], at[1]);
    else if (w.top !== null) { fell = w.top - at[1]; w.top = null; }
    w.at = at; w.yaw = yaw; w.mode = mode; w.then = then;
    if (w.seat && mode !== 'lounge' && then - (this.props.get(w.seat)?.touched ?? 0) > 800 && d > 0.05) this.standUp(w);
    for (const h of [...w.hands]) {
      const p = this.props.get(h);
      if (!p || p.now.s !== 'held') { w.hands = w.hands.filter((q) => q !== h); continue; }
      p.touched = then;
      if (p.rule.carry?.how !== 'follow') p.now.at = this.at(p, then);
      if (p.now.two) { const a = this.people.get(p.now.by), b = this.people.get(p.now.two); if (a && b && gap(a.at, b.at) > ARMS) { this.near(at, 60, { k: 'oops', what: 'far', id: p.id }); const mid = this.at(p, then); a.hands = a.hands.filter((q) => q !== h); b.hands = b.hands.filter((q) => q !== h); delete p.now.two; this.rest(p, mid, yaw, w.id, then); continue; } }
      if (p.rule.kind === 'sofa' && (mode === 'swim' || mode === 'fling')) { this.letGo(w, then, h); continue; }
      if (p.rule.trouble === 'slops') this.slop(w, p, dt / 1000, fell, then);
      if (p.rule.trouble === 'burns') this.burn(w, p, 0, then, fell);
      if (p.rule.trouble === 'melts' && mode === 'swim' && p.level > 0) { p.level = 0; this.touch(p); w.host.send({ k: 'oops', what: 'melt', id: p.id }); }
    }
    for (const v of this.visits) v.moved?.(w, dt, then, fell);
    this.wander(w, then);
    if (fell > 0.6) { const flat = then - w.flopped < 900; w.landed = flat ? then : w.landed; const both = flat && [...this.people.values()].some((o) => o !== w && sameRoom(o, w) && Math.abs(o.landed - then) < BEAT && gap(o.at, at) < 14); this.happened(w, { k: 'land', fell, flat, both }, then); }
    this.look(w, then);
  }
  private slop(w: Watcher, p: Prop, dt: number, fell: number, now: number): void {
    const was = w.slosh.level, { slopped } = slosh(w.slosh, dt, w.speed, w.mode === 'swim' ? 99 : fell * 1.6, w.mode === 'glide');
    if (slopped) { p.level = w.slosh.level; this.touch(p); this.near(w.at, 40, { k: 'oops', what: 'spill', id: p.id }); }
    if (w.slosh.level < 0.97 && SPRINGS.some((s) => beside(s, w.at, 2.7, 3))) { w.slosh.level = Math.min(1, w.slosh.level + dt * 0.6); if (w.slosh.level >= 0.97 || was < 0.3) { w.slosh.level = Math.max(w.slosh.level, was); } if (Math.floor(w.slosh.level * 5) !== Math.floor(was * 5) || w.slosh.level >= 0.97) { p.level = w.slosh.level >= 0.97 ? 1 : w.slosh.level; if (p.level === 1) w.slosh.level = 1; this.touch(p); this.near(w.at, 40, { k: 'oops', what: 'spring', id: p.id }); } }
    void now;
  }
  /** Where they have been, for their own map. */
  private wander(w: Watcher, now: number): void {
    const cell = fogCell(w.at[0], w.at[2]);
    if (cell === null || cell === w.cell) { if (now - w.saw < 1500) return; } w.saw = now;
    if (cell !== null && cell !== w.cell) { w.cell = cell; const fog = seenIn(w.log.fog, cell) && w.log.fog.length > 4 ? w.log.fog : lightUp(w.log.fog, w.at[0], w.at[2]); if (fog !== w.log.fog) { w.log.fog = fog; w.dirty = true; } }
    const zone = inTown(w.at[0], w.at[2]) ? null : zoneAt(w.at[0], w.at[2]), place = FAR_PLACES.find((q) => Math.hypot(q.x - w.at[0], q.z - w.at[2]) < q.r + 2);
    for (const k of [zone, place?.id]) if (k && !w.log.been.includes(k)) { w.log.been.push(k); this.noted(w); }
  }

  // ------------------------------------------------------------ judging

  private happened(w: Watcher, did: Did, now: number): void { for (const v of this.visits) v.did?.(w, did, now); this.look(w, now, did); }
  /** Look at everything somebody has open. */
  look(w: Watcher, now: number, did?: Did): void {
    const folk = did ? [] : w.host.folk();
    for (const [id, o] of Object.entries(w.log.on)) {
      if (o.aside) continue;
      const quest = BOOK.get(id), step = quest?.steps[o.s];
      if (!quest || !step) continue;
      let m = w.mem.get(id);
      if (!m) w.mem.set(id, (m = blank(o.n)));
      const seen: Seen = { now, me: { at: w.at, mode: w.mode, still: now - w.stirred }, did, look: w.look ?? undefined, left: step.do === 'answer' ? (step.beat === 'left' ? (id.includes('echo') ? this.view().echo : this.view().knock).beats : undefined) : undefined, prop: (k) => this.seenBy(w, nameOfProp(quest, k, w.id), now), weight: step.do === 'prop' ? this.weightAt(here(step.at), step.r, now) : undefined };
      if (step.do === 'hush' && step.folk) { this.secrets(w, quest, step, m, seen, folk, now); continue; }
      const v = judge(step, seen, m);
      if (v.missed) w.host.send({ k: 'now', id, s: o.s, say: 'missed', miss: v.missed, n: 0 });
      else if (v.nearly) w.host.send({ k: 'now', id, s: o.s, say: 'nearly', n: v.n ?? 0 });
      if (v.done) { this.done(w, quest, now, v.left); continue; }
      if (v.n !== undefined) this.progress(w, quest, o.s, v.n, now, step.do === 'fit' || step.do === 'flop');
    }
  }
  private progress(w: Watcher, quest: Quest, s: number, n: number, now: number, lasting: boolean): void {
    const whole = Math.floor(n), o = w.log.on[quest.id]!, was = (w.mem.get(quest.id) as Memory & { shown?: number }).shown;
    if (whole === was) return;
    (w.mem.get(quest.id) as Memory & { shown?: number }).shown = whole;
    w.host.send({ k: 'now', id: quest.id, s, n, say: 'n' });
    this.near(w.at, NEARBY, { k: 'also', who: w.id, id: quest.id, s, n: whole }, w, w.id);
    if (!lasting) return;
    o.n = whole; w.dirty = true;
    // A log that fits, or a crack in the ice, is there for everybody who is at it.
    for (const b of this.beside(w, quest, s)) { const m = b.mem.get(quest.id) ?? blank(); if (m.n < whole) { m.n = whole; b.mem.set(quest.id, m); b.log.on[quest.id]!.n = whole; b.dirty = true; b.host.send({ k: 'now', id: quest.id, s, n, say: 'n', with: w.name }); } }
    void now;
  }
  private beside(w: Watcher, quest: Quest, s: number): Watcher[] { return [...this.people.values()].filter((b) => b !== w && sameRoom(b, w) && b.log.on[quest.id]?.s === s && !b.log.on[quest.id]!.aside && gap(b.at, w.at) < TOGETHER); }

  /** Each of the six wants to be sat beside. One at a time, in any order. */
  private secrets(w: Watcher, quest: Quest, step: Extract<Step, { do: 'hush' }>, m: Memory, seen: Seen, folk: P3[], now: number): void {
    const o = w.log.on[quest.id]!;
    let near = -1, best = 3.4;
    folk.forEach((f, i) => { const d = gap(f, w.at); if (!((o.n ?? 0) & (1 << i)) && d < best) { near = i; best = d; } });
    if (near < 0) { m.since = null; return; }
    if (w.speed < 4 || w.mode === 'sit') w.host.pause(near, 2.5);
    if (m.told !== near + 10) { m.told = near + 10; m.since = null; }
    const sits = w.mode === 'sit' && now - w.stirred > 150;
    if (!sits) { if (m.since !== null && now - m.since > 2 * BEAT) w.host.send({ k: 'now', id: quest.id, s: o.s, say: 'missed', miss: 'first', n: near }); m.since = null; return; }
    m.since ??= now;
    if (now - m.since < step.beats * BEAT) return;
    m.since = null;
    o.n = (o.n ?? 0) | (1 << near); w.dirty = true;
    const heard = [0, 1, 2, 3, 4, 5].filter((i) => o.n! & (1 << i)).length;
    w.host.send({ k: 'now', id: quest.id, s: o.s, say: 'n', n: near });
    if (heard === 6) this.done(w, quest, now); else this.noted(w, true);
    void seen;
  }
  /** Somebody has come all the way on something. */
  rode(w: Watcher, what: string, now: number): void { this.happened(w, { k: 'rode', what }, now); this.noted(w, true); }
  private weightAt(at: P3, r: number, now: number): number {
    let sum = 0;
    for (const w of this.people.values()) if (beside(w.at, at, r, 1.8) && !AIR.has(w.mode)) sum += 1 + w.hands.reduce((n, h) => n + (this.props.get(h)?.rule.weight ?? 0), 0);
    for (const p of this.props.values()) if (p.now.s === 'rest' && !p.inside && beside(this.at(p, now), at, r, 1.8)) sum += p.rule.weight;
    return sum;
  }

  /** One step is done, for whoever did it and for everybody who was at the same thing beside them. */
  done(w: Watcher, quest: Quest, now: number, left?: number[]): void {
    const s = w.log.on[quest.id]!.s, all = [w, ...this.beside(w, quest, s)];
    this.after(w, quest, s, now, left);
    for (const b of all) {
      const end = further(b.log, quest, now);
      b.mem.set(quest.id, blank());
      this.noted(b, true);
      b.host.send({ k: 'now', id: quest.id, s: s + 1, say: end ? 'done' : 'step', ...(b === w ? {} : { with: w.name }) });
    }
    // The next step may be done already: somebody else was here first.
    for (const b of all) if (b.log.on[quest.id]) this.look(b, now);
  }
  /** What is different in the valley afterwards. */
  private after(w: Watcher, quest: Quest, s: number, now: number, left?: number[]): void {
    const mine = this.signed(w, now), last = s === quest.steps.length - 1;
    if (quest.id === 'door-in-the-bridge' && quest.steps[s]!.do === 'answer') this.door = now + 90_000;
    if (left) { const kept = { ...mine, beats: left }, step = quest.steps[s]!; if (step.do === 'leave' && step.what === 'echo') this.world.echo = kept; else this.world.knock = kept; }
    for (const v of this.visits) v.after?.(w, quest, s, now);
    if (!last) { if (left || quest.id === 'door-in-the-bridge') this.changed(!!left); return; }
    const n = (this.world.marks[quest.id]?.n ?? 0) + 1;
    this.world.marks[quest.id] = { ...mine, n, ...(quest.id === 'worst-singer' ? { until: now + 20 * 60_000 } : {}) };
    if (quest.id === 'door-in-the-bridge') this.door = now + 2200;
    if (quest.id === 'one-match') { this.world.lamp = { ...mine, until: nextDawn(now) }; this.letGo(w, now); this.vanish(`torch-${w.id}`); }
    if (quest.id === 'tooth-marks') this.vanish(`clay-${w.id}`);
    if (quest.id === 'boat-in-the-tree') for (const o of ['oar-1', 'oar-2']) { const p = this.props.get(o)!; p.touched = now; }
    if (quest.id === 'ear-to-the-tree') this.near(w.at, 45, { k: 'scene', what: 'ending', at: now, name: w.name }, w);
    if (quest.id === 'count-to-eight') this.near(w.at, 90, { k: 'scene', what: 'below', at: now, name: w.name }, w);
    this.changed();
  }

  // ------------------------------------------------------------ time

  /** Twenty times a second is plenty; most of it is nothing. */
  tick(now: number): void {
    if (this.late.size && now >= this.sweepAt) { this.sweepAt = now + PAGE_MS; this.catchUp(now); }
    if (!this.people.size) return;
    if (now - this.last >= 100 || now < this.last) {
      const before = this.last;
      this.last = now;
      for (const w of this.people.values()) { for (const h of w.hands) { const p = this.props.get(h); if (p?.rule.trouble === 'burns') this.burn(w, p, Math.min(400, now - before), now, 0); } this.look(w, now); if (w.owed ? now - w.kept >= PAGE_MS : w.dirty && now - w.kept >= OPEN_MS && Object.keys(w.log.on).length && (w.host.known?.() ?? true)) { w.kept = now; this.keep(w, now); } }
      for (const p of [...this.props.values()]) this.mind(p, now);
      if (this.door && this.door - now < 20_000) {
        // Never shut on anybody.
        const a = ROOM.points[0]!, b = ROOM.points[1]!, mid: P3 = [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2];
        if ([...this.people.values()].some((w) => beside(w.at, mid, 4, 1.6))) { this.door = now + 30_000; this.worldNews = true; } else if (this.door < now) { this.door = 0; this.worldNews = true; }
      }
      if (this.world.lamp && this.world.lamp.until! < now) { this.world.lamp = null; this.changed(); }
      for (const v of this.visits) v.tick?.(now);
      this.writeSoon(now);
    }
    if (this.news.size) { const news = [...this.news.keys()].flatMap((id) => this.props.get(id) ?? []); this.news.clear(); this.all((room) => { const props = this.viewsFor(news, room); return props.length ? { k: 'props', props } : null; }); }
    if (this.worldNews) { this.worldNews = false; this.all((room) => ({ k: 'world', world: this.view(room) })); }
  }
  private mind(p: Prop, now: number): void {
    const s = p.now;
    if (s.s === 'go') { if (now - s.t0 >= wayLength(s.way)) this.landed(p, now); return; }
    if (s.s === 'held') { if (!this.people.has(s.by)) { this.rest(p, s.at, s.yaw, '', now); } return; }
    const idle = now - p.touched, wet = this.under.water(s.at[0], s.at[2]), sunk = wet !== null && groundHeight(s.at[0], s.at[2]) < wet - 0.4;
    if (p.riders.length) { p.riders = p.riders.filter((r) => this.people.has(r)); return; }
    if (p.rule.own) { if (idle > p.rule.backMs!) this.vanish(p.id); return; }
    if (p.rule.kind === 'guest') {
      if (p.inside) { if (idle > 25_000 && ![...this.people.values()].some((w) => w.log.on['upside-down-dinner'] && gap(w.at, p.rule.home) < 60)) { delete p.inside; this.send(p, arc(ROOF_DOOR.at, p.rule.home, 2.5, 1.6), 'back', p.rule.yaw, '', now); } return; }
      if (idle > p.rule.backMs! && gap(s.at, p.rule.home) > 0.5) this.goHome(p, now);
      return;
    }
    if (p.rule.kind === 'sofa') {
      // It stays where it was left. Only out of the water, or from where nobody could ever reach it, somebody brings it to the nearest road.
      if ((sunk && idle > 12_000) || (silly(s.at, p.rule) && idle > 10 * 60_000)) { const to = roadBeside(s.at); this.send(p, arc(s.at, to, 6, 2.6), 'back', s.yaw, '', now); this.near(s.at, NEARBY, { k: 'oops', what: 'back', id: p.id }); }
      return;
    }
    if (p.rule.kind === 'oar' && gap(s.at, OARS_AT) < 7) { if (idle > 60_000 && ![...this.people.values()].some((w) => gap(w.at, OARS_AT) < 40)) this.goHome(p, now); return; }
    if (((sunk && idle > 6000) || (p.rule.backMs && idle > p.rule.backMs)) && gap(s.at, p.rule.home) > 0.5) this.goHome(p, now);
  }
  /** Before the lights go out. */
  close(now: number): void {
    for (const w of this.people.values()) if (w.dirty) this.keep(w, now);
    this.catchUp(now);
    if (this.loaded && this.dirty) this.write(now);
  }

  /** Where somebody's open steps want them, for tests and for their AI. */
  aim(id: string, quest: string): P3 | null {
    const w = this.people.get(id), q = BOOK.get(quest), s = w && q?.steps[w.log.on[quest]?.s ?? 99];
    return w && q && s ? aimOf(s, (k) => this.seenBy(w, nameOfProp(q, k, id), this.last)) : null;
  }
}
export { newLog, THROWS, wayAt };
