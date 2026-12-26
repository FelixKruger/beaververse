// One copy of the town, and the memory every copy shares. No Node, no browser: the same Room runs on the server and
// alone in a tab. Everything that lasts is a Fact; the world is what you get by reading the facts in order.
import { madeBy } from './contributions.ts';
import { landingBeside, islandDoor, Gestures, readHidden, keepBeaverReport, forgetReports, townIsle } from './meet.ts';
import { FOLK_WORDS } from './folk-words.ts';
import { FolkRoom } from './folk-room.ts';
import type { TalkBrain } from './folk-talk.ts';
import { FlopBook } from './flop.ts';
import type { Flop } from './flop.ts';
import { ISLE_BYTES, readIsle, tooBusy } from './isle.ts';
import { forgotten } from './forget.ts';
import { Homes } from './home-room.ts';
import { Quests } from './quest-room.ts';
import { forgetLeaks, LeakRoom } from './leak-room.ts';
import { LOTS } from './far-places.ts';
import { brought, LANTERNS, makersOf, themeCalled } from './together.ts';
import type { Finished, Together } from './together.ts';
import type { Isle } from './isle.ts';
import { patchEarth, readEarthPatch } from './earth.ts';
import type { EarthPatch } from './earth.ts';
import { RINGS, bite, plainLog, readLog } from './log.ts';
import type { LogShape } from './log.ts';
import { BELL, GATE, SHORTCUTS, SPOTS, TREE, groundHeight } from './plan.ts';
import type { P3 } from './plan.ts';
import { NestRoom } from './nest-room.ts';
import { CROSS, POND, PondSim, SLOTS, beatAt, facing, inPond, other, slapStrength, slotAt, stumpAt } from './pond.ts';
import type { Stump } from './pond.ts';
import { costOf, paceOf } from './moves.ts';
import { cellGap, cellOf, due, paceFor, RATE, rateOf, SEND, STEPS_AT_ONCE, TICK } from './near.ts';
import { onThrow, slingNear } from './slings.ts';
import type { Throw } from './slings.ts';
import { MODES, PHRASES, PROTOCOL } from './protocol.ts';
import type { Band, Coat, Companion, IsleCard, Mode, News, Person, RimLog, ToRoom, ToYou, TownThing, Wish } from './protocol.ts';
import { AWAY, HAT, PLONK, isleWords, newId, newKey, sha256, tooBig } from './small.ts';
import { readThing } from './thing.ts';
import type { Thing } from './thing.ts';
import type { Ruling, Sharing } from './ruling.ts';
import { keepRuling, wishFor } from './town-decisions.ts';
import { rng } from './noise.ts';
import { friendlyName, hasBadWords, hasLink, isFriendlyName, readLine, readName } from './words.ts';

export { AWAY, PLONK, isleWords, newId, newKey, sha256, thingSize, tooBig } from './small.ts';

export const RULES = {
  /** One town and its valley. A new copy of town opens a little earlier. */
  people: 36,
  logsEach: 2,
  /** Things one beaver may have standing in town at once. */
  thingsEach: 4,
  raiseAfterMs: 6000,
  undoMs: 10 * 60_000,
  reports: 2,
  /** Metres from a stump's centre that still count as standing on it. */
  stand: 0.75,
  bandsSent: 14,
  glowing: 10,
  lineLetters: 240,
  hat: HAT,
  /** What the whole town can hold. One stubborn visitor must never be able to fill it for everybody. */
  versions: 80, wishesEach: 12, wishes: 20_000, beavers: 60_000, isles: 4_000, isleLetters: 30_000_000,
  /** Lasting facts in one UTC day, from everybody together. Cloudflare's free day has room for about four times as many rows. */
  factsADay: 24_000,
  /** Of those, at most so many for the notebooks and signs of the valley. The rest is always there for whoever builds. */
  questsADay: 12_000,
} as const;
export const RIVER = 'river';
/** Whoever builds wishes while everyone sleeps. */
export const NIGHT = 'night';

// ---------------------------------------------------------------- the memory

/** Someone the town remembers. The key itself is never kept, only its SHA-256. */
export interface Keeper { id: string; hash: string; name: string; chosen: boolean; coat: Coat; mark: number; slapped: boolean; seen: number; logs: number }
/** One version of something standing in a spot. `room` is the friends room it was made in. */
/** How somebody made it: described it in words, built it with an AI, or set it by hand. */
export type How = 'words' | 'ai' | 'hands';
export interface Piece { id: string; spot: string; thing: Thing; by: string; mark: number; at: number; from?: string; how?: How; ai?: string; rings: { by: string; mark: number }[]; state: 'shown' | 'waiting'; room: string | null }
export interface KeptWish extends Wish { room: string | null; offered?: true; sharing?: Sharing; votes?: { by: string; group: string }[] }
/** `who` is the person the line talks about, so it can go when they do. It never leaves the server. */
interface Note extends News { about?: string; n?: number; who?: string }

export interface World {
  /** Which ring is on the rim now, counting from 1. */
  ring: number;
  rim: RimLog[];
  /** When the ring on the rim was filled, if it is about to go up. */
  full: number | null;
  bands: Band[];
  /** Every version that ever stood in a spot, oldest first. */
  pieces: Record<string, Piece[]>;
  verdicts: Record<string, 'undone' | 'hidden' | 'cleared'>;
  reports: Record<string, string[]>;
  wishes: KeptWish[];
  rulings: Ruling[];
  isles: Record<string, { id: string; isle: Isle; at: number; by?: string; repo?: string }>;
  removed: Record<string, import('./protocol.ts').RemovedIsle>;
  links: Record<string, { id: string; repo: string; at: number }>;
  people: Record<string, Keeper>;
  news: Record<string, Note[]>;
  /** What everybody is building towards now, and what they have finished. */
  together: Together | null;
  finished: Finished[];
}

export type Fact =
  | { k: 'begin'; at: number; ring: number; rim: RimLog[]; bands: Band[]; pieces: Piece[]; people: { id: string; name: string }[]; islands?: { id: string; by: string; isle: Isle; at: number }[] }
  | { k: 'person'; at: number; keeper: Keeper }
  | { k: 'coat'; at: number; by: string; coat: Coat; name: string; chosen: boolean }
  | { k: 'slapped'; at: number; by: string }
  | { k: 'seen'; at: number; by: string }
  | { k: 'log'; at: number; log: RimLog }
  | { k: 'raise'; at: number; rim: RimLog[] }
  | { k: 'piece'; at: number; piece: Piece; ruling?: Ruling }
  | { k: 'undo'; at: number; by: string; id: string }
  | { k: 'report'; at: number; by: string; id: string; desk?: true }
  | { k: 'review'; at: number; id: string; ok: boolean }
  | { k: 'back'; at: number; id: string; ruling?: Ruling }
  | { k: 'wish'; at: number; wish: KeptWish }
  | { k: 'together'; at: number; theme: string; because: string; who: Together['who']; finished?: Omit<Finished, 'at'> }
  | { k: 'wish-paw'; at: number; id: string; by: string; group: string }
  | { k: 'ruling'; at: number; ruling: Ruling }
  | { k: 'wish-is'; at: number; id: string; state: Wish['state']; note?: string; by?: string }
  | { k: 'isle'; at: number; by: string; id: string; isle: Isle }
  | { k: 'isle-put'; at: number; by: string; id: string; isle: Isle; repo?: string; fresh?: true }
  | { k: 'isle-earth'; at: number; by: string; id: string; patch: EarthPatch }
  | { k: 'isle-delete'; at: number; by: string; id: string }
  | { k: 'isle-restore'; at: number; by: string; id: string }
  | { k: 'link'; at: number; by: string; id: string; repo: string }
  | { k: 'thrown'; at: number; hat: string; n: number };

export interface Store {
  privateGet?(key: string): string | null;
  privateSet?(key: string, value: string | null): void;
  privateBatch?(rows: [key: string, value: string | null][]): void;
  erase?(world: World, owner: string): void;
  /** The last snapshot, and every fact kept since. */
  load(): { base: World | null; facts: Fact[] };
  /** Returns only once the fact is safely kept, and throws if it could not be. */
  append(fact: Fact): void;
  /** Called now and then so loading stays quick. */
  snapshot(world: World): void;
  /** Facts somebody else has written to the same place since we last looked. */
  others(): Fact[];
  /** True where there is far more room than in a browser tab, so the whole picture is written less often. */
  readonly roomy?: boolean;
  /** A town file (see writeTown) to start from when nothing has been kept yet. */
  readonly seed?: unknown;
}

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Forgets everything when it goes. */
export class MemoryStore implements Store {
  private readonly privateRows = new Map<string, string>();
  privateGet(key: string): string | null { return this.privateRows.get(key) ?? null; }
  privateSet(key: string, value: string | null): void { if (value === null) this.privateRows.delete(key); else this.privateRows.set(key, value); }
  erase(world: World, owner: string): void { this.snapshot(world); for (const row of ['notes', 'light', 'quest']) this.privateRows.delete(`${row}:${owner}`); }
  readonly seed: unknown;
  private base: World | null = null;
  private facts: Fact[] = [];
  constructor(seed?: unknown) { this.seed = seed; }
  load(): { base: World | null; facts: Fact[] } { return copy({ base: this.base, facts: this.facts }); }
  append(fact: Fact): void { this.facts.push(copy(fact)); }
  snapshot(world: World): void { this.base = copy(world); this.facts = []; }
  others(): Fact[] { return []; }
}

export interface KeyValue { get(key: string): string | null; set(key: string, value: string): void; remove?(key: string): void }

/** Keeps the town in anything shaped like localStorage. Two tabs may share it: neither overwrites the other's facts. */
export class KeyValueStore implements Store {
  readonly seed: unknown;
  private readonly kv: KeyValue;
  private readonly prefix: string;
  private next = 0;
  private late: Fact[] = [];
  /** A private window may refuse to keep anything. Then this visit is simply remembered until the tab closes. */
  private readonly lasting: boolean;
  constructor(kv: KeyValue, prefix = 'nearly', seed?: unknown) {
    this.seed = seed; this.prefix = prefix;
    kv.set(`${prefix}.try`, 'yes');
    this.lasting = kv.get(`${prefix}.try`) === 'yes';
    const memory = new Map<string, string>();
    this.kv = this.lasting ? kv : { get: (k) => memory.get(k) ?? null, set: (k, v) => { memory.set(k, v); }, remove: (k) => { memory.delete(k); } };
  }
  private key(n: number): string { return `${this.prefix}.${n}`; }
  privateGet(key: string): string | null { return this.kv.get(`${this.prefix}.rows.${key}`) || null; }
  privateSet(key: string, value: string | null): void {
    const path = `${this.prefix}.rows.${key}`;
    if (value === null) this.clear(path); else this.put(path, value);
  }
  privateBatch(rows: [string, string | null][]): void {
    const prior: [string, string | null][] = [];
    try {
      for (const [k, v] of rows) { prior.push([k, this.privateGet(k)]); this.privateSet(k, v); }
    } catch (error) {
      for (const [k, v] of prior.reverse()) this.privateSet(k, v);
      throw error;
    }
  }
  erase(world: World, owner: string): void {
    this.snapshot(world);
    this.privateSet(`notes:${owner}`, null);
    this.privateSet(`light:${owner}`, null);
    this.privateSet(`quest:${owner}`, null);
  }
  private put(key: string, value: string): void {
    this.kv.set(key, value);
    if (this.kv.get(key) !== value) throw new Error('This browser has no room left to keep the town in.');
  }
  private clear(key: string): void { if (this.kv.remove) this.kv.remove(key); else this.kv.set(key, ''); }
  private catchUp(into: Fact[]): void {
    for (let text = this.kv.get(this.key(this.next)); text; text = this.kv.get(this.key(++this.next))) { try { into.push(JSON.parse(text) as Fact); } catch { /* one unreadable fact does not lose the rest */ } }
  }
  load(): { base: World | null; facts: Fact[] } {
    const facts: Fact[] = [];
    let base: World | null = null;
    try {
      const saved = JSON.parse(this.kv.get(`${this.prefix}.world`) || 'null') as { upto: number; world: World } | null;
      if (saved) { base = saved.world; this.next = saved.upto; }
    } catch { /* A half-written snapshot is ignored; the facts are still there. */ }
    this.catchUp(facts);
    return { base, facts };
  }
  append(fact: Fact): void { this.catchUp(this.late); this.put(this.key(this.next), JSON.stringify(fact)); this.next++; }
  snapshot(world: World): void {
    const upto = this.next;
    this.put(`${this.prefix}.world`, JSON.stringify({ upto, world }));
    for (let n = upto - 1; n >= 0 && this.kv.get(this.key(n)); n--) this.clear(this.key(n));
  }
  others(): Fact[] { this.catchUp(this.late); const out = this.late; this.late = []; return out; }
}

// ---------------------------------------------------------------- small tools

/** A leaky allowance: `most` at once, refilled at `perSecond`. */
export class Allowance {
  private left: number;
  private then = 0;
  readonly most: number;
  readonly perSecond: number;
  constructor(most: number, perSecond: number) { this.most = most; this.perSecond = perSecond; this.left = most; }
  take(now: number): boolean {
    if (this.then) this.left = Math.min(this.most, this.left + (Math.max(0, now - this.then) / 1000) * this.perSecond);
    this.then = now;
    if (this.left < 1) return false;
    this.left--;
    return true;
  }
}

/** One allowance for each name, for at most five thousand names. The oldest makes room, so nobody can wipe everybody's by turning up with many. */
export function paced(all: Map<string, Allowance>, name: string, fresh: () => Allowance): Allowance {
  const allow = all.get(name) ?? fresh();
  all.delete(name); all.set(name, allow);
  if (all.size > 5000) all.delete(all.keys().next().value!);
  return allow;
}

type Fields = Record<string, unknown>;
const fields = (v: unknown): Fields => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Fields) : {});
const within = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const whole = (v: unknown, lo: number, hi: number): number | null => (Number.isInteger(v) ? within(v, lo, hi) : null);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, places: number) => Math.round(v * places) / places;
const flat = (dx: number, dz: number) => Math.hypot(dx, dz);

const PLAIN_COAT: Coat = { fur: 0, scarf: '#3c4a86', hat: null };
export function readCoat(raw: unknown): Coat | null {
  const c = fields(raw), fur = within(c.fur, 0, 360);
  const label = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max && /^(#[0-9a-f]{6}|[a-z0-9-]+)$/i.test(v) && !hasBadWords(v);
  if (fur === null || !label(c.scarf, 24) || !(c.hat === null || label(c.hat, 40))) return null;
  return { fur: round(fur, 1000), scarf: c.scarf, hat: c.hat };
}

/** What a stranger's piece must pass before other strangers see it without anyone looking first. */
export const looksFine = (thing: Thing): boolean => !hasBadWords(thing.name) && !hasLink(thing.name) && thing.parts.filter((p) => p.m === 'glow').length <= RULES.glowing;

// The logs that came with the tree. Between them they ask a question the empty places can answer.
const chewed = (wood: number, bites: [place: number, depth: number, reach: number][]): LogShape => bites.reduce((log, [place, depth, reach]) => bite(log, place, depth, reach), plainLog(wood));
const RIVER_LOGS: LogShape[] = [
  chewed(5, [[0.46, 52, 2.6], [0.55, 30, 2.2]]),
  chewed(0, [[0.3, 22, 1.8], [0.68, 18, 1.6]]),
  chewed(1, [[0.16, 62, 2.4], [0.84, 58, 2.4], [0.5, 8, 2]]),
  chewed(5, [[0.4, 34, 2.2], [0.62, 26, 2]]),
  chewed(4, [[0.5, 52, 4.2]]),
  chewed(2, [[0.12, 40, 2], [0.88, 44, 2.2]]),
];
const riverLog = (slot: number, shape: LogShape, at: number): RimLog => ({ id: newId('l'), slot, log: shape, by: RIVER, mark: 0, at });
const firstRing = (at: number): RimLog[] => [1, 9, 3, 12].map((slot, i) => riverLog(slot, RIVER_LOGS[i]!, at));
function freshRing(at: number, random: () => number): RimLog[] {
  const a = Math.floor(random() * SLOTS), b = (a + [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13][Math.floor(random() * 12)]!) % SLOTS, first = Math.floor(random() * RIVER_LOGS.length);
  return [riverLog(a, RIVER_LOGS[first]!, at), riverLog(b, RIVER_LOGS[(first + 2) % RIVER_LOGS.length]!, at)];
}

// ---------------------------------------------------------------- facts into world

const emptyWorld = (): World => ({ ring: 1, rim: [], full: null, bands: [], pieces: {}, verdicts: {}, reports: {}, wishes: [], rulings: [], isles: {}, links: {}, people: {}, news: {}, removed: {}, together: null, finished: [] });
const NEWS_KEPT = 20, MONTH = 30 * 86_400_000;
const slotPlace = (slot: number): P3 => { const { x, z } = slotAt(slot); return [round(x, 100), POND.rim, round(z, 100)]; };
const spotPlace = (spot: string): P3 => SPOTS.find((s) => s.id === spot)?.at ?? [BELL.x, POND.rim, -POND.f];

export function pieceById(w: World, id: string): Piece | null {
  for (const versions of Object.values(w.pieces)) { const found = versions.find((p) => p.id === id); if (found) return found; }
  return null;
}
const logById = (w: World, id: string): RimLog | null => w.rim.find((l) => l.id === id) ?? w.bands.flatMap((b) => b.logs).find((l) => l.id === id) ?? null;
/** Standing where any stranger can see it. */
export const isUp = (w: World, p: Piece): boolean => p.state === 'shown' && w.verdicts[p.id] !== 'undone' && w.verdicts[p.id] !== 'hidden';
const nameOf = (w: World, by: string): string => (by === RIVER ? 'the river' : by === NIGHT ? 'the night shift' : w.people[by]?.name ?? 'a visitor from before');

interface Told { to: string; note: Note }

/** The only place the world changes. Must give the same world for the same facts, for ever. */
function change(w: World, f: Fact): Told[] {
  const told: Told[] = [];
  const tell = (to: string, note: Note) => {
    const keeper = w.people[to];
    if (!keeper) return;
    const list = (w.news[to] ??= []);
    const same = note.kind === 'thrown' ? list.find((n) => n.kind === 'thrown' && n.about === note.about) : undefined;
    if (same) { same.n = (same.n ?? 0) + note.n!; same.at = note.at; same.text = thrownText(same.n); } else list.push(note);
    if (list.length > NEWS_KEPT) list.shift();
    told.push({ to, note });
  };
  switch (f.k) {
    case 'begin':
      Object.assign(w, emptyWorld(), { ring: f.ring, rim: f.rim, bands: f.bands });
      for (const p of f.pieces) (w.pieces[p.spot] ??= []).push(p);
      for (const { id, name } of f.people) w.people[id] = { id, hash: '', name, chosen: true, coat: PLAIN_COAT, mark: 0, slapped: true, seen: 0, logs: 0 };
      for (const i of f.islands ?? []) w.isles[i.id] = i;
      if (w.rim.length === SLOTS) w.full = f.at;
      break;
    case 'person': w.people[f.keeper.id] = f.keeper; break;
    case 'coat': { const k = w.people[f.by]; if (k) Object.assign(k, { coat: f.coat, name: f.name, chosen: f.chosen }); break; }
    case 'slapped': { const k = w.people[f.by]; if (k) k.slapped = true; break; }
    case 'seen': {
      const k = w.people[f.by];
      if (k) k.seen = f.at;
      const left = (w.news[f.by] ?? []).filter((n) => n.at > f.at);
      if (left.length) w.news[f.by] = left; else delete w.news[f.by];
      break;
    }
    case 'log': {
      const { log } = f;
      if (w.rim.some((l) => l.slot === log.slot)) break;
      w.rim.push(log);
      const k = w.people[log.by];
      if (k) k.logs++;
      if (w.rim.length === SLOTS) w.full = f.at;
      const across = w.rim.find((l) => l.slot === facing(log.slot));
      if (across && across.by !== log.by) tell(across.by, { kind: 'answered', at: f.at, who: log.by, text: `${nameOf(w, log.by)} set a log across the water from yours. They sound together now.`, go: slotPlace(log.slot) });
      break;
    }
    case 'raise': {
      for (const by of new Set(w.rim.map((l) => l.by))) tell(by, { kind: 'raised', at: f.at, text: `Ring ${w.ring} filled up and went up the tree, with your log in it.`, go: [TREE.x, 0, TREE.z + TREE.flare + 2] });
      w.bands.push({ n: w.ring, logs: w.rim, at: f.at });
      w.ring++; w.rim = f.rim; w.full = null;
      break;
    }
    case 'piece': {
      const { piece } = f, before = piece.from ? pieceById(w, piece.from) : null;
      const versions = (w.pieces[piece.spot] ??= []);
      versions.push(piece);
      if (versions.length > RULES.versions) { const [old] = versions.splice(0, 1); delete w.verdicts[old!.id]; delete w.reports[old!.id]; }
      if (before && before.by !== piece.by && piece.state === 'shown') tell(before.by, { kind: 'changed', at: f.at, who: piece.by, text: piece.spot === PLONK ? `${nameOf(w, piece.by)} gave Old Plonk a new hat. Yours is safe in the box.` : `${nameOf(w, piece.by)} carried on with your "${before.thing.name}". Your mark is still on it.`, go: spotPlace(piece.spot) });
      if (f.ruling) keepRuling(w, f.ruling, piece, tell);
      break;
    }
    case 'undo': {
      const at = w.rim.findIndex((l) => l.id === f.id);
      if (at < 0) { w.verdicts[f.id] = 'undone'; break; }
      w.rim.splice(at, 1); w.full = null;
      const k = w.people[f.by];
      if (k) k.logs--;
      break;
    }
    case 'report': {
      const by = (w.reports[f.id] ??= []);
      if (!by.includes(f.by)) by.push(f.by);
      if (!f.desk && by.length >= RULES.reports && (!w.verdicts[f.id] || (w.verdicts[f.id] === 'cleared' && onLake(w).some(i => i.id === f.id)))) w.verdicts[f.id] = 'hidden';
      break;
    }
    case 'ruling': keepRuling(w, f.ruling, f.ruling.target === 'piece' ? pieceById(w, f.ruling.id) : null, tell); break;
    case 'wish-paw': {
      const wish = w.wishes.find(q => q.id === f.id);
      if (wish) (wish.votes ??= []).push({ by: f.by, group: f.group });
      break;
    }
    case 'review': {
      const piece = pieceById(w, f.id), waited = piece?.state === 'waiting';
      w.verdicts[f.id] = f.ok ? 'cleared' : 'hidden';
      // An island that has been looked at starts with a clean slate.
      if (!piece) delete w.reports[f.id];
      if (piece && f.ok) piece.state = 'shown';
      if (piece && f.ok && waited) tell(piece.by, { kind: 'hung', at: f.at, text: `Your "${piece.thing.name}" is up in town for everyone now.`, go: spotPlace(piece.spot) });
      break;
    }
    case 'back': {
      const piece = pieceById(w, f.id);
      if (!piece) break;
      const versions = w.pieces[piece.spot]!;
      versions.push(...versions.splice(versions.indexOf(piece), 1));
      w.verdicts[f.id] = 'cleared'; piece.state = 'shown';
      if (f.ruling) keepRuling(w, f.ruling, piece, tell);
      break;
    }
    case 'wish': w.wishes.push(f.wish); break;
    case 'together': {
      if (f.finished) {
        w.finished.push({ ...f.finished, at: f.at });
        if (w.finished.length > 500) w.finished.shift();
        const name = themeCalled(f.finished.theme)?.name, makers = new Set(f.finished.pieces.flatMap((id) => pieceById(w, id)?.by ?? []));
        if (name) for (const by of makers) tell(by, { kind: 'built', at: f.at, text: `The whole town finished ${name}, with something of yours in it.${w.finished.length <= LANTERNS ? ' A new lantern is on the pond.' : ''}`, go: [0, POND.rim, POND.f + 3] });
      }
      // The next piece can arrive in the same millisecond. Break ties by ledger order, including on replay.
      const alreadyHere = Object.values(w.pieces).flat().filter(p => p.at === f.at).map(p => p.id);
      w.together = { theme: f.theme, at: f.at, because: f.because, who: f.who, alreadyHere };
      break;
    }
    case 'wish-is': {
      const wish = w.wishes.find((q) => q.id === f.id);
      if (!wish) break;
      const was = wish.state;
      wish.state = f.state;
      if (f.note) wish.note = f.note;
      if (f.state === 'built' && was !== 'built' && f.by !== wish.by) tell(wish.by, { kind: 'built', at: f.at, text: `Somebody made your wish: "${wish.text}"`, ...(wish.spot ? { go: spotPlace(wish.spot) } : {}) });
      break;
    }
    case 'isle-earth': { const i = Object.values(w.isles).find(i => i.id === f.id); if (i) { i.isle = { ...i.isle, earth: patchEarth(i.isle.earth, f.patch) }; i.at = f.at; } break; }
    case 'isle-put': { const key = Object.keys(w.isles).find((k) => w.isles[k]!.id === f.id) ?? f.id; w.isles[key] = { id: f.id, by: f.by, isle: f.isle, at: f.at, ...(f.repo ? { repo: f.repo } : {}) }; break; }
    case 'isle-delete': { const key = Object.keys(w.isles).find((k) => w.isles[k]!.id === f.id); if (key) { const i = w.isles[key]!; w.removed[f.by] = { id: i.id, isle: i.isle, at: i.at, deleted: f.at, ...(i.repo ? { repo: i.repo } : {}) }; delete w.isles[key]; if (key === f.by) delete w.links[f.by]; } for (const [by, i] of Object.entries(w.removed)) if (f.at - i.deleted > MONTH) delete w.removed[by]; break; }
    case 'isle-restore': { const i = w.removed[f.by]; if (i?.id === f.id) { w.isles[i.id] = { id: i.id, by: f.by, isle: i.isle, at: f.at, ...(i.repo ? { repo: i.repo } : {}) }; delete w.removed[f.by]; } break; }
    case 'isle': w.isles[f.by] = { id: f.id, isle: f.isle, at: f.at }; break;
    case 'link': w.links[f.by] = { id: f.id, repo: f.repo, at: f.at }; break;
    case 'thrown': { const hat = pieceById(w, f.hat); if (hat) tell(hat.by, { kind: 'thrown', at: f.at, text: thrownText(f.n), about: f.hat, n: f.n, go: [BELL.x, POND.rim, -POND.f] }); break; }
  }
  return told;
}
const thrownText = (n: number) => (n === 1 ? 'Old Plonk was thrown at the bell once in your hat.' : `Old Plonk was thrown at the bell ${n} times in your hat.`);

/** Everything the town remembers. Every Room on the same Store shares one. */
export class Ledger {
  readonly homes: Homes;
  /** The sofa, the fish and everybody's notebook of small stories. */
  readonly quests: Quests;
  readonly recorded = new Set<(fact: Fact) => void>();
  beforeForget?: (id: string) => void;
  /** Changes made outside record(), after the entire batch or replacement snapshot is in place. */
  readonly reloaded = new Set<() => void>();
  /** Moments that change nothing in town but belong in somebody's diary. */
  readonly moments = new Set<(owner: string, flop: Flop) => void>();
  readonly world: World = emptyWorld();
  readonly rooms = new Set<Room>();
  /** Who is in which room now. A person can only be in one place. */
  readonly present = new Map<string, { room: Room; client: string }>();
  private readonly store: Store;
  private readonly random: () => number;
  /** People the town would know by their key without having written them down: whoever is here, or has only just left. */
  private readonly expected = new Map<string, { keeper: Keeper; allow: Map<string, Allowance>; until: number }>();
  private readonly byHash = new Map<string, Keeper>();
  private readonly thrown = new Map<string, number>();
  private since = 0;
  private weight = 0;
  private readonly heavy = new Map<string, number>();
  private spent: { day: number; facts: number; quests?: number } = { day: 0, facts: 0 };
  private nextLook = 0;
  private nextFlush = 0;
  // Absolute centimetres let the last stroke on a cell win, even across undo.
  private readonly digging = new Map<string, { id: string; start: number; last: number; at: number; cells: Map<number, number>; springs?: EarthPatch['springs']; dams?: EarthPatch['dams'] }>();

  constructor(store: Store, now: number, random: () => number) {
    this.store = store; this.random = random;
    this.homes = new Homes(store);
    this.quests = new Quests(store, { room: (at) => !this.full(at) && !(this.spent.day === dayOf(at) && (this.spent.quests ?? 0) >= RULES.questsADay), wrote: () => this.wrote(true) }, random);
    const { base, facts } = store.load();
    if (base) Object.assign(this.world, base);
    for (const f of facts) change(this.world, f);
    this.since = facts.length;
    if (this.world.rim.length === SLOTS && this.world.full === null) this.world.full = now;
    for (const i of [...Object.values(this.world.isles), ...Object.values(this.world.removed)]) this.heavy.set(i.id, JSON.stringify(i.isle).length);
    try { const kept = JSON.parse(store.privateGet?.('spent') ?? 'null') as { day: number; facts: number; quests?: number } | null; if (kept && Number.isSafeInteger(kept.day) && Number.isSafeInteger(kept.facts)) this.spent = kept; } catch { /* counted afresh */ }
    for (const k of Object.values(this.world.people)) if (k.hash) this.byHash.set(k.hash, k);
    if (!base && !facts.length) this.record(readTown(store.seed, now) ?? { k: 'begin', at: now, ring: 1, rim: firstRing(now), bands: [], pieces: [], people: [] });
  }

  /** Keep a fact, then let it change the world, then let every room show it. Throws, changing nothing, if it cannot be kept. */
  record(fact: Fact): void {
    if (fact.k === 'isle-put' || fact.k === 'isle-delete' || fact.k === 'isle-restore') this.finishEarth(fact.by);
    this.store.append(fact);
    this.take(fact);
    this.count(fact);
  }

  /** Make the stroke visible now, including to somebody arriving before the next write. */
  stroke(by: string, id: string, patch: EarthPatch, now: number, at: number): void {
    if (this.digging.get(by)?.id !== id) this.finishEarth(by);
    const batch = this.digging.get(by) ?? { id, start: now, last: now, at, cells: new Map<number, number>(), springs: undefined, dams: undefined };
    for (const [i, v] of patch.cells) batch.cells.set(i, v);
    batch.springs = patch.springs ?? batch.springs;
    batch.dams = patch.dams ?? batch.dams;
    batch.last = now; batch.at = at;
    this.digging.set(by, batch);
    this.take({ k: 'isle-earth', by, id, patch, at });
  }

  finishEarth(by: string): void {
    const batch = this.digging.get(by);
    if (!batch) return;
    const { id, at, cells, springs, dams } = batch;
    // The wire limit applies to one incoming stroke. A durable batch is bounded by the field.
    const fact: Fact = { k: 'isle-earth', by, id, at, patch: { cells: [...cells], ...(springs && { springs }), ...(dams && { dams }) } };
    this.store.append(fact); // leave queued for retry on a failed write
    this.digging.delete(by);
    this.count(fact); // already applied and sent
  }

  /** Why nothing more can be kept just now, or null. Playing, walking and talking always go on. */
  full(now: number, isle?: Isle): string | null {
    if (this.spent.day === dayOf(now) && this.spent.facts >= RULES.factsADay) return 'The town has written down all it can for one day. It has room again after midnight, UTC. You still have what you made.';
    if (!isle) return null;
    let letters = JSON.stringify(isle).length;
    for (const n of this.heavy.values()) letters += n;
    return this.heavy.size >= RULES.isles || letters > RULES.isleLetters ? 'The lake is full for now. Download your island as a file, and load it back when there is room.' : null;
  }

  /** Every lasting write counts towards the day, also those that are not facts of the town, like a page of somebody's notebook. */
  wrote(quest = false): void {
    const day = dayOf(Date.now()), today = this.spent.day === day;
    this.spent = { day, facts: (today ? this.spent.facts : 0) + 1, quests: ((today && this.spent.quests) || 0) + (quest ? 1 : 0) };
    if (this.spent.facts % 100 === 0) this.store.privateSet?.('spent', JSON.stringify(this.spent));
  }
  /** New clothes at the door: a few times, then now and then. */
  mayChange(id: string, now: number): boolean { return paced(this.dressing, id, () => new Allowance(3, 1 / 300)).take(now); }
  private readonly dressing = new Map<string, Allowance>();
  private count(fact: Fact): void {
    this.wrote();
    for (const listen of this.recorded) listen(fact);
    // Islands are heavy, and a browser tab only has about 5 MB to keep a town in.
    this.weight += fact.k === 'isle' || fact.k === 'isle-put' || fact.k === 'isle-earth' ? JSON.stringify(fact).length : 500;
    if (++this.since >= 400 || this.weight > (this.store.roomy ? 8_000_000 : 1_500_000)) this.save();
  }
  private take(fact: Fact): void {
    const f = copy(fact), told = change(this.world, f);
    if (f.k === 'person' && f.keeper.hash) this.byHash.set(f.keeper.hash, f.keeper);
    if (f.k === 'isle-put' || f.k === 'isle') this.heavy.set(f.id, JSON.stringify(f.isle).length);
    if (f.k === 'isle-delete') { const left = new Set([...Object.values(this.world.isles), ...Object.values(this.world.removed)].map((i) => i.id)); for (const id of this.heavy.keys()) if (!left.has(id)) this.heavy.delete(id); }
    for (const room of [...this.rooms]) room.heard(f);
    // Whoever is here saw Plonk fly; the count is for people who were away.
    for (const { to, note } of told) if (note.kind !== 'thrown') this.present.get(to)?.room.tell(to, { t: 'news', news: [wireNews(note)] });
  }

  find(key: unknown): { keeper: Keeper; allow: Map<string, Allowance> } | null {
    if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(key)) return null;
    const hash = sha256(key), recent = this.expected.get(hash), keeper = this.byHash.get(hash) ?? recent?.keeper;
    return keeper ? { keeper, allow: recent?.allow ?? new Map() } : null;
  }
  /** A returning visitor can have a stable public tag even without a stored person row. */
  visitorTag(key: unknown): string | null {
    if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(key) || this.erased(key)) return null;
    const hash = sha256(key), id = 'b' + BigInt('0x' + hash.slice(0, 13)).toString(36).padStart(10, '0').slice(-10);
    return this.knows(id, hash) ? null : id;
  }
  remember(key: string): Keeper | null {
    const found = this.find(key)?.keeper;
    if (!found || this.world.people[found.id]) return found ?? null;
    if (this.full(Date.now()) || Object.keys(this.world.people).length >= RULES.beavers) return null;
    this.record({ k: 'person', at: Date.now(), keeper: found });
    return found;
  }
  forget(owner: string, take: boolean, key: string): void {
    if (!this.store.erase) throw new Error('This store cannot erase a person.');
    this.catchUp();
    const here = this.present.get(owner); if (here) here.room.leave(here.client);
    // A dig still waiting to be written would put them back in the town's memory a moment later.
    this.digging.delete(owner);
    this.store.privateSet?.(`forgot:${sha256('erased:'+key)}`,'1');
    // First everything small that names them, so the clean-up below also wipes where it stood.
    forgetReports(this.store, owner);
    forgetLeaks(this.store, owner);
    this.homes.forget(owner, Date.now());
    this.quests.forget(owner);
    this.beforeForget?.(owner);
    const next = forgotten(this.world, owner, take);
    this.store.erase(next, owner);
    Object.assign(this.world, next);
    for (const [hash, p] of this.byHash) if (p.id === owner) this.byHash.delete(hash);
    for (const [hash, p] of this.expected) if (p.keeper.id === owner) this.expected.delete(hash);
    for (const hat of this.thrown.keys()) if (!next.people[pieceById(next, hat)?.by ?? '']) this.thrown.delete(hat);
    this.heavy.clear(); for (const i of [...Object.values(next.isles), ...Object.values(next.removed)]) this.heavy.set(i.id, JSON.stringify(i.isle).length);
    for (const room of this.rooms) room.erased(owner);
    this.since = 0; this.weight = 0;
    for (const listen of this.reloaded) listen();
  }
  erased(key: string): boolean { return this.store.privateGet?.(`forgot:${sha256('erased:'+key)}`) === '1'; }
  expect(keeper: Keeper, allow: Map<string, Allowance>, until: number): void {
    this.expected.delete(keeper.hash); this.expected.set(keeper.hash, { keeper, allow, until });
    if (this.expected.size > 5000) this.expected.delete(this.expected.keys().next().value!);
  }

  /** Is this tag already somebody else's? Anyone written down, anyone here or only just gone, and whoever made something in a town that came from a file. */
  knows(id: string, hash: string): boolean {
    const w = this.world, kept = w.people[id];
    if (kept) return kept.hash !== hash;
    if ([...this.expected.values()].some((e) => e.keeper.id === id && e.keeper.hash !== hash)) return true;
    return [...w.rim, ...w.bands.flatMap((b) => b.logs), ...Object.values(w.pieces).flat(), ...w.wishes].some((x) => x.by === id) || Object.entries(w.isles).some(([key, i]) => (i.by ?? key) === id) || id in w.links || id in w.removed;
  }

  plonkThrown(hat: string): void { this.thrown.set(hat, (this.thrown.get(hat) ?? 0) + 1); }

  tick(now: number): void {
    this.homes.tick(now);
    this.quests.tick(now);
    for (const [by, batch] of this.digging) if (now - batch.start >= 3000 || now - batch.last >= 350) this.finishEarth(by);
    if (this.world.full !== null && now >= this.world.full + RULES.raiseAfterMs) this.record({ k: 'raise', at: now, rim: freshRing(now, this.random) });
    if (now >= this.nextLook) { this.nextLook = now + 2000; this.catchUp(); }
    if (now < this.nextFlush) return;
    this.nextFlush = now + 60_000;
    this.flush(now);
    for (const [hash, { until }] of this.expected) if (now > until) this.expected.delete(hash);
  }
  private flush(now: number): void {
    for (const [hat, n] of this.thrown) { this.thrown.delete(hat); this.record({ k: 'thrown', at: now, hat, n }); }
  }
  /** Take in what another program has written to the same store. */
  catchUp(): void {
    const facts = this.store.others();
    for (const f of facts) this.take(f);
    if (facts.length) for (const listen of this.reloaded) listen();
  }
  private save(): void { this.catchUp(); if (!this.since) return; this.store.snapshot(this.world); this.since = 0; this.weight = 0; let letters = 0; for (const n of this.heavy.values()) letters += n; this.spent.facts += Math.ceil(letters / 400_000); }
  /** Before the lights go out. */
  close(now: number): void { for (const by of this.digging.keys()) this.finishEarth(by); this.quests.close(now); this.flush(now); this.save(); }

  isle(id: string): Isle | null {
    const found = Object.values(this.world.isles).find((i) => i.id === id);
    return found && found.isle.door !== 'me' && !offLake(this.world, id) ? found.isle : null;
  }
}
const dayOf = (ms: number): number => Math.floor(ms / 86_400_000);
const wireNews = ({ kind, at, text, go }: Note): News => ({ kind, at, text, ...(go ? { go } : {}) });

const ledgers = new WeakMap<Store, Ledger>();
export function ledgerOf(store: Store, now = Date.now(), random: () => number = Math.random): Ledger {
  let ledger = ledgers.get(store);
  if (!ledger) ledgers.set(store, (ledger = new Ledger(store, now, random)));
  return ledger;
}

// ---------------------------------------------------------------- the town as one readable file

export interface TownFile {
  v: 1; town: 'Nearly'; written: string; ring: number; rim: RimLog[]; bands: Band[]; things: Omit<Piece, 'state' | 'room'>[];
  /** Only names people chose for themselves. */
  islands?: { id: string; by: string; isle: Isle; at: number }[];
  makers: Record<string, string>;
  wishes: Record<Wish['state'], number>;
}
/** No keys, no wish text, nothing hidden or still waiting. */
export function writeTown(w: World, now: number): TownFile {
  const log = ({ id, slot, log: shape, by, mark, at }: RimLog): RimLog => ({ id, slot, log: w.verdicts[id] === 'hidden' ? plainLog(shape.wood) : shape, by, mark, at, ...(w.verdicts[id] === 'hidden' ? { plain: true } : {}) });
  const rim = w.rim.map(log), bands = w.bands.map((b) => ({ n: b.n, at: b.at, logs: b.logs.map(log) }));
  const things = Object.values(w.pieces).flat().filter((p) => isUp(w, p)).map(({ state: _, room: __, ...p }) => p);
  const makers: Record<string, string> = {}, wishes = { waiting: 0, building: 0, built: 0, 'not-this-time': 0 };
  for (const by of [...rim, ...bands.flatMap((b) => b.logs), ...things, ...things.flatMap((t) => t.rings)].map((x) => x.by)) if (w.people[by]?.chosen) makers[by] = w.people[by].name;
  for (const wish of w.wishes) wishes[wish.state]++;
  return { v: 1, town: 'Nearly', written: new Date(now).toISOString(), ring: w.ring, rim, bands, things, makers, wishes, islands: Object.entries(w.isles).filter(([, i]) => i.isle.door === 'open').map(([key, i]) => ({ id: i.id, by: i.by ?? key, isle: i.isle, at: i.at })) };
}
/** Reads a town file as carefully as if a stranger had written it. */
export function readTown(raw: unknown, now: number): Extract<Fact, { k: 'begin' }> | null {
  const town = fields(raw);
  if (town.v !== 1) return null;
  const list = (v: unknown, max: number): Fields[] => (Array.isArray(v) ? v.slice(0, max).map(fields) : []);
  const id = (v: unknown): string | null => (typeof v === 'string' && /^[a-z][a-z0-9-]{1,23}$/.test(v) ? v : null);
  const stamp = (v: unknown) => within(v, 0, 8e15) ?? now, mark = (v: unknown) => whole(v, 0, 9999) ?? 0;
  const ring = (v: unknown): RimLog[] => {
    const slots = new Map<number, RimLog>();
    for (const q of list(v, SLOTS)) {
      const slot = whole(q.slot, 0, SLOTS - 1), log = readLog(q.log), key = id(q.id), by = id(q.by);
      if (slot !== null && log && key && by) slots.set(slot, { id: key, slot, log, by, mark: mark(q.mark), at: stamp(q.at), ...(q.plain === true ? { plain: true } : {}) });
    }
    return [...slots.values()];
  };
  const pieces: Piece[] = [];
  for (const q of list(town.things, 100_000)) {
    const key = id(q.id), by = id(q.by), thing = readThing(q.thing), spot = q.spot === PLONK ? PLONK : SPOTS.find((s) => s.id === q.spot)?.id, from = id(q.from);
    if (!key || !by || !thing.ok || !spot) continue;
    pieces.push({ id: key, spot, thing: thing.thing, by, mark: mark(q.mark), at: stamp(q.at), ...(from ? { from } : {}), rings: list(q.rings, 24).flatMap((r) => { const maker = id(r.by); return maker ? [{ by: maker, mark: mark(r.mark) }] : []; }), state: 'shown', room: null });
  }
  const people = Object.entries(fields(town.makers)).flatMap(([key, name]) => { const read = readName(name); return id(key) && read.ok ? [{ id: key, name: read.name }] : []; });
  const bands = list(town.bands, 10_000).map((b, i) => ({ n: whole(b.n, 1, 1e6) ?? i + 1, at: stamp(b.at), logs: ring(b.logs) }));
  return { k: 'begin', at: now, ring: whole(town.ring, 1, 1e6) ?? bands.length + 1, rim: ring(town.rim), bands, pieces, people, islands: list(town.islands, 10000).flatMap((i) => { const isle = readIsle(i.isle), key = id(i.id), by = id(i.by); return isle && key && by && isle.door === 'open' ? [{ id: key, by, isle, at: stamp(i.at) }] : []; }) };
}

// ---------------------------------------------------------------- one copy of the town

type Kind = Exclude<ToRoom['t'], 'pulse' | 'pulse-off' | 'wish-paw' | 'chat-report' | 'chat-show' | 'come-here' | 'come-go'>;
/** How often each kind of message may come from one person: this many at once, then this many a second. */
const PACE_OF: Record<Kind, [most: number, perSecond: number]> = {
  'meet-hide': [24, 2], 'meet-report': [4, 0.01], 'meet-card': [4, 1], 'meet-slap': [5, 2], 'meet-wave': [4, 0.8], 'meet-go': [2, 0.2], folk: [4, 0.3], hello: [4, 0.2], move: [50, 30], path: [40, 20], slap: [4, 1.6], log: [6, 0.5], thing: [4, 0.1], 'plonk-hat': [3, 0.07], undo: [6, 0.5], wish: [3, 0.02], phrase: [4, 0.5], say: [6, 0.8], paw: [4, 0.5], coat: [5, 0.3], report: [4, 0.01],
  'agent-remember': [2, 0.02], home: [40, 12], quest: [40, 14], leak: [10, 4], reach: [30, 13], gust: [4, 0.9], palm: [30, 13],
  'agent-invite': [4, 0.1], 'agent-mine': [4, 0.5], 'agent-home': [6, 1], 'agent-tell': [6, 0.5], 'agent-allow': [6, 0.5], 'offer-answer': [10, 1], 'isle-save': [6, 0.012], 'isle-earth': [24, 12], 'isle-act': [12, 0.05], 'isle-link': [3, 0.02], place: [8, 0.5], ping: [6, 1],
};
/** What writes something down for good. */
export const LASTS: ReadonlySet<string> = new Set<Kind>(['meet-report', 'log', 'thing', 'plonk-hat', 'wish', 'coat', 'report', 'isle-save', 'isle-earth', 'isle-act', 'isle-link']);
/** Metres from the middle of town within which the townsfolk are worth hearing about. */
const FOLK_SEEN = 95;

export type OwnerTalk = Extract<ToRoom, { t: 'agent-invite' | 'agent-mine' | 'agent-home' | 'agent-remember' | 'agent-tell' | 'agent-allow' | 'offer-answer' }>;
/** Where a person's own agent comes in. Only the live town has one. */
export interface Door {
  heard(room: Room, person: string, message: OwnerTalk): string | null;
  arrived(room: Room, person: string): void;
  left(room: Room, person: string): void;
}

export interface Here {
  client: string;
  me: Person;
  hidden: Set<string>;
  held: string | null;
  heldOut: { to: string; until: number } | null;
  keeper: Keeper;
  allow: Map<string, Allowance>;
  /** Seconds of moving they have saved up. Infinite until the first step says where they really are. */
  reach: number;
  /** The island they are on, kept only while they are, for friends who arrive later. */
  isle?: Isle | null;
  movedAt: number;
  moved: boolean;
  /** The tick their last step was in, so that everybody who hears more rarely still hears where it ended. */
  movedIn: number;
  /** How often their browser was told to send. */
  every: number;
  /** The sling that threw them, or the cloud that has them, and since when. */
  thrown: { q: Throw; at: number } | null;
  drift: { from: P3; at: number } | null;
  joined: number;
  stepped: boolean;
  /** Metres a second, upwards. */
  vy: number;
  /** Where this person was last told each other person is. */
  knows: Map<string, string | null>;
  /** What their screen shows in each slot and spot. */
  saw: Map<string, { id: string; stamp: string }>;
  warned: number;
  isleLater: Map<string, Fields>;
  /** The newest version of each island that came down this very line. */
  wrote: Map<string, number>;
}
interface Planned { by: string; beat: number; stump: Stump; hold: number }

export interface RoomOptions {
  id: string;
  /** Joined by a link: typing works and new things show at once. */
  friends: boolean;
  store: Store;
  now: () => number;
  send: (to: string, message: ToYou) => void;
  random?: () => number;
  door?: Door;
  brain?: TalkBrain;
  desk?: boolean;
  household?: (client: string) => string;
}

export class Room {
  chat?: (p: Here, raw: unknown, phrase: boolean, peer?: Here) => void;
  readonly id: string;
  readonly friends: boolean;
  /** Milliseconds at beat 0. */
  readonly zero: number;
  readonly sim = new PondSim();
  readonly folk: FolkRoom;
  readonly flops = new FlopBook();
  /** One Leak Too Many: the event on the dam. */
  /** Who has a paw in the valley, up in the treetop. */
  readonly nest: NestRoom;
  readonly leak: LeakRoom;
  private readonly gestures = new Gestures();
  private readonly pitches = new Map<string, number>();
  /** Everyone here, by client id. */
  readonly people = new Map<string, Here>();
  readonly ledger: Ledger;
  private readonly now: () => number;
  private readonly sendRaw: (to: string, message: ToYou) => void;
  private readonly store: Store;
  private readonly random: () => number;
  private readonly door: Door | null;
  private readonly desk: boolean;
  private readonly household: (client: string) => string;
  private readonly onStump = new Map<number, string[]>();
  private planned: Planned[] = [];
  private lastMoves = 0;
  private ticks = 0;
  private duskBoard = false;
  private lastLeft: number | null = null;
  private presence(): void { this.everyone({ t: 'presence', count: this.people.size, lastLeft: this.lastLeft }); }
  private nextGrumble = 0;

  constructor({ id, friends, store, now, send, random = Math.random, door, brain, desk = false, household = () => '' }: RoomOptions) {
    this.id = id; this.friends = friends; this.now = now; this.sendRaw = send; this.store = store; this.random = random; this.door = door ?? null;
    this.zero = now();
    this.desk = desk && !friends;
    this.household = household;
    this.ledger = ledgerOf(store, now(), random);
    this.ledger.rooms.add(this);
    this.sim.logs = this.ledger.world.rim.length;
    this.nest = new NestRoom((m, but) => this.everyone(m, but));
    this.leak = new LeakRoom({ id, store, zero: this.zero, now: this.zero, people: () => [...this.people.values()].map((p) => p.me), everyone: (m) => this.everyone(m), tell: (person, m) => this.tell(person, m), wrote: () => this.ledger.wrote() });
    this.folk = new FolkRoom({ brain, people: () => [...this.people.values()].filter(p => !p.me.place).map(p => ({id:p.me.id,at:p.me.at,mode:p.me.mode})), things: owner => this.thingsFor(owner), logs: () => this.ledger.world.rim.length, maker: by => { const k=this.ledger.world.people[by]; return k?.chosen ? k.name : 'a town builder'; }, send: (owner,m) => this.tell(owner,m), all: m => { for (const [client, p] of this.people) if (!p.me.place && flat(p.me.at[0], p.me.at[2]) < FOLK_SEEN) this.send(client, m); } });
  }
  /** This copy is no longer needed. What was made in it stays. */
  close(): void { this.leak.close(this.now()); for (const client of [...this.people.keys()]) this.leave(client); this.ledger.rooms.delete(this); }

  beat(): number { return beatAt(this.now(), this.zero); }
  /** Someone here, by their lasting id. */
  person(id: string): Here | null { for (const p of this.people.values()) if (p.me.id === id) return p; return null; }
  tell(person: string, message: ToYou): void { const p = this.person(person); if (p) this.send(p.client, message); }
  private send(client: string, m: ToYou): void {
    const p = this.people.get(client);
    if (p?.hidden.size) {
      if ('by' in m && p.hidden.has(m.by) || 'from' in m && p.hidden.has(m.from) ||
          m.t === 'join' && p.hidden.has(m.person.id) ||
          (m.t === 'place' || m.t === 'coat' || m.t === 'reach' || m.t === 'palm') && p.hidden.has(m.id) ||
          m.t === 'wave' && m.wave.by.some(id => p.hidden.has(id)) ||
          m.t === 'ripple' && p.hidden.has(m.ripple.by) ||
          m.t === 'arrive' && m.a.wave.by.some(id => p.hidden.has(id))) return;
      if (m.t === 'moves') { const visible = m.m.filter(([id]) => !p.hidden.has(id)); if (visible.length) this.sendRaw(client, { t: 'moves', m: visible }); return; }
      if (m.t === 'flops') { this.sendRaw(client, { ...m, flop: m.flop && !p.hidden.has(m.flop.by) ? m.flop : null, best: m.best.filter(f => !p.hidden.has(f.by)) }); return; }
    }
    this.sendRaw(client, m);
  }
  private everyone(message: ToYou, but?: string): void { for (const client of this.people.keys()) if (client !== but) this.send(client, message); }
  private no(client: string, what: string, why: string, out?: 'room' | 'old' | 'moved'): string { this.send(client, { t: 'no', what, why, ...(out ? { out } : {}) }); return why; }

  /** Returns false, having said why, if they cannot come in. */
  join(client: string, hello: unknown): boolean {
    const h = fields(hello), refuse = (why: string, out?: 'room' | 'old') => { this.no(client, 'hello', why, out); return false; };
    if (this.people.has(client)) return refuse('You are already here.');
    if (h.t !== 'hello' || h.v !== PROTOCOL) return refuse('The town has changed since this page was opened. Reload it to come in.', 'old');
    const now = this.now(), known = this.ledger.find(h.key), before = known && this.ledger.present.get(known.keeper.id);
    if (this.people.size - (before?.room === this ? 1 : 0) >= RULES.people) return refuse(`This room is full: ${RULES.people} is as many as fit in one valley.`, 'room');
    if (before) { before.room.no(before.client, 'hello', 'Your beaver came in somewhere else, so this window let go.', 'moved'); before.room.leave(before.client); }

    let key = h.key as string, keeper = known?.keeper;
    if (!keeper) {
      // A visitor who has kept nothing still returns as the same beaver after a server restart, without writing a visitor record.
      key = typeof h.key === 'string' && /^[A-Za-z0-9_-]{22}$/.test(h.key) && !this.ledger.erased(h.key) ? h.key : newKey();
      const hash = sha256(key);
      // The tag is public and short, so a patient stranger could craft a key that lands on somebody else's. Then they get another.
      const id = this.ledger.visitorTag(key) ?? newId('b');
      keeper = { id, hash, name: friendlyName(rng(parseInt(sha256(id).slice(0, 8), 16))), chosen: false, coat: PLAIN_COAT, mark: 1 + parseInt(hash.slice(13, 17), 16) % 999, slapped: false, seen: 0, logs: 0 };
    }
    const wanted = h.name === null || h.name === undefined || h.name === keeper.name ? null : readName(h.name), coat = readCoat(h.coat) ?? keeper.coat;
    const name = wanted?.ok ? wanted.name : keeper.name, chosen = wanted?.ok ? !isFriendlyName(name) : keeper.chosen;
    if (!this.known(keeper)) Object.assign(keeper, { name, chosen, coat });
    else if ((name !== keeper.name || JSON.stringify(coat) !== JSON.stringify(keeper.coat)) && !this.ledger.full(now) && this.ledger.mayChange(keeper.id, now)) try { this.ledger.record({ k: 'coat', at: now, by: keeper.id, coat, name, chosen }); } catch (error) { console.error(error); }

    const me: Person = { id: keeper.id, name, coat, at: [GATE.x, GATE.y, GATE.z], yaw: GATE.yaw, mode: 'hold', companion: null };
    const p: Here = { client, me, keeper, hidden: readHidden(h.hidden), held: null, heldOut: null, allow: known?.allow ?? new Map(), reach: Infinity, joined: now, stepped: false, movedAt: now, moved: false, movedIn: 0, every: SEND.close, thrown: null, drift: null, vy: 0, knows: new Map(), saw: new Map(), warned: 0, isleLater: new Map(), wrote: new Map() };
    this.people.set(client, p);
    this.ledger.present.set(me.id, { room: this, client });
    this.ledger.expect(keeper, p.allow, Infinity);
    this.ledger.homes.refresh(me.id, now);
    const w = this.ledger.world, rim = w.rim.map((l) => this.dressLog(l, me.id)), standing = this.thingsFor(me.id);
    for (const l of rim) p.saw.set(`slot ${l.slot}`, logStamp(l));
    for (const t of standing) p.saw.set(t.spot, { id: t.id, stamp: t.state });
    this.send(client, {
      t: 'welcome', you: { ...me }, key, room: this.id, friends: this.friends, zero: this.zero, now, people: [...this.people.values()].filter((q) => q !== p && !p.hidden.has(q.me.id)).map((q) => this.seenBy(q, p)), rim,
      bands: w.bands.slice(-RULES.bandsSent).map((b) => this.dressBand(b, me.id)), things: standing.filter((t) => t.spot !== PLONK), hat: standing.find((t) => t.spot === PLONK) ?? null, waves: this.sim.waves.filter((wave) => !wave.by.some((id) => p.hidden.has(id))).map((wave) => ({ ...wave })),
      wishes: w.wishes.slice(-60).map((q) => this.dressWish(q, me.id)), isles: this.islesFor(me.id), isle: ownIsles(w, me.id)[0]?.isle ?? null, own: ownIsles(w, me.id), removed: removedIsle(w, me.id, now), news: (w.news[me.id] ?? []).filter((n) => n.at > keeper.seen).map(wireNews), logs: w.rim.length + w.bands.reduce((n, b) => n + b.logs.length, 0),
    });
    this.send(client, { t: 'flops', flop: null, best: this.flops.atBell(now) ?? this.flops.best, dusk: this.flops.atBell(now) !== null });
    if (wanted && !wanted.ok) this.no(client, 'coat', wanted.why);
    for (const o of this.people.values()) if (o !== p && this.placeFor(o, p).isle) this.tellPlace(p, o, true);
    this.everyone({ t: 'join', person: { ...me } }, client);
    const together = this.togetherNow();
    if (together) this.send(client, together);
    this.presence();
    this.sendMade(p);
    this.leak.join(me.id);
    this.folk.join(me.id);
    this.door?.arrived(this, me.id);
    return true;
  }

  leave(client: string): void {
    const p = this.people.get(client);
    if (!p) return;
    try { this.ledger.finishEarth(p.me.id); } catch (error) { console.error(error); }
    this.saveLater(p);
    this.ledger.homes.close(p.me.id, this.now());
    this.ledger.quests.leave(p.me.id, this.now());
    this.releasePaw(p);
    this.people.delete(client);
    this.folk.leave(p.me.id);
    this.leak.leave(p.me.id);
    this.gestures.leave(p.me.id);
    this.flops.forget(p.me.id); this.pitches.delete(p.me.id);
    this.unplan(p.me.id);
    if (this.ledger.present.get(p.me.id)?.client === client) this.ledger.present.delete(p.me.id);
    this.ledger.expect(p.keeper, p.allow, this.now() + 10 * 60_000);
    this.nest.forget(p.me.id);
    this.everyone({ t: 'leave', id: p.me.id });
    this.lastLeft = Math.floor(this.now() / 3_600_000) * 3_600_000;
    this.presence();
    // Written down only when it clears some news, or when the last time is long ago.
    const { seen } = this.ledger.world.people[p.me.id] ?? { seen: Infinity }, news = this.ledger.world.news[p.me.id]?.length;
    if (this.known(p.keeper) && (news || this.now() - seen > 6 * 3_600_000) && !this.ledger.full(this.now())) try { this.ledger.record({ k: 'seen', at: this.now(), by: p.me.id }); } catch (error) { console.error(error); }
    this.door?.left(this, p.me.id);
  }

  /** Returns why it was refused, having told them, or null when all is well. */
  handle(client: string, message: unknown): string | null {
    this.ledger.catchUp();
    const p = this.people.get(client), m = fields(message), t = typeof m.t === 'string' && Object.hasOwn(PACE_OF, m.t) ? (m.t as Kind) : null;
    if (!p) return t === 'hello' ? (this.join(client, m), null) : this.no(client, 'hello', 'Say hello first.');
    if (!t) return this.no(client, 'message', 'That is not something this town understands.');
    const now = this.now();
    let allow = p.allow.get(t);
    if (!allow) p.allow.set(t, (allow = new Allowance(...PACE_OF[t])));
    if (!(t === 'home' && m.action === 'stop') && !(this.chat && t === 'say') && !(t === 'paw' && m.letGo === true) && !allow.take(now)) {
      // Islands are saved after every small change. Keep the newest and write it when there is room.
      if (t === 'isle-save' && m.id === undefined && p.me.place) m.id = p.me.place;
      if (t === 'isle-save' && (m.id === undefined || ownIsles(this.ledger.world, p.me.id).some((i) => i.id === m.id))) { p.isleLater.set(String(m.id ?? 'legacy'), m); return null; }
      const why = 'That was a little quick. Give it a moment and try again.';
      if (t !== 'move' && t !== 'path' && now - p.warned > 1000) { p.warned = now; this.no(client, t, why); }
      return why;
    }
    try {
      const why = (LASTS.has(t) ? this.ledger.full(now) : null) ?? this.act(p, t, m, now);
      return why === null ? null : this.no(client, t, why);
    } catch (error) {
      console.error(error);
      return this.no(client, t, 'The town could not keep that right now. You still have it, so try again in a moment.');
    }
  }

  private act(p: Here, t: Kind, m: Fields, now: number): string | null {
    const me = p.me.id;
    switch (t) {
      // Coming back from somewhere without closing the line: in again by the front door.
      case 'hello': this.leave(p.client); this.join(p.client, m); return null;
      case 'folk': void this.folk.handle(me, m.what, m.text, now).catch(() => this.no(p.client, 'folk', FOLK_WORDS.lost)); return null;
      case 'meet-hide': {
        if (typeof m.id === 'string' && /^b[a-z0-9]{10}$/.test(m.id) && m.id !== me && p.hidden.size < 240) p.hidden.add(m.id);
        return null;
      }
      case 'meet-report': {
        const target = typeof m.id === 'string' ? this.person(m.id) : null;
        if (!target || target === p) return 'They are not here any more.';
        if (!keepBeaverReport(this.store, { at: now, by: me, id: target.me.id, room: this.id })) return 'Could not reach whoever looks after the town.';
        return this.kept(p, target.me.id, t);
      }
      case 'meet-go': return this.goTo(p, m.to);
      case 'meet-wave': {
        const q = typeof m.to === 'string' ? this.person(m.to) : null;
        if (!q || p === q) return 'They are not here any more.';
        this.everyone(this.gestures.wave(me, q.me.id, now));
        return null;
      }
      case 'meet-slap': {
        const high = this.gestures.slap(p.me, [...this.people.values()].map(q => q.me), now);
        if (high) this.everyone(high);
        return null;
      }
      case 'meet-card': {
        const card = this.gestures.card(p.me, m.flop, m.n, now);
        if (card) this.everyone(card);
        return null;
      }
      case 'move': return this.move(p, m, now);
      case 'path': return this.path(p, m, now);
      case 'home': return this.atHome(p, m, now);
      case 'quest': return this.quest(p, m, now);
      case 'leak': return this.leak.act(p.me, m, now);
      case 'reach': return this.nest.reach(p.me, m, now);
      case 'gust': return this.nest.gust(p.me, m, now);
      case 'palm': return this.nest.palm(p.me, m, now);
      case 'slap': return this.slap(p, m);
      case 'log': return this.log(p, m, now);
      case 'thing': return this.thing(p, m, 'thing', now);
      case 'plonk-hat': return this.thing(p, m, 'hat', now);
      case 'undo': return this.undo(p, m, now);
      case 'report': return this.report(p, m, now);
      case 'wish': {
        const text = readLine(m.text, RULES.lineLetters), spot = m.spot === null ? null : SPOTS.find((s) => s.id === m.spot)?.id;
        if (!text || text.length < 3) return `A wish is 3 to ${RULES.lineLetters} letters.`;
        if (spot === undefined) return 'There is no such spot in town.';
        const { wishes } = this.ledger.world;
        if (wishes.filter((q) => q.by === me && q.state === 'waiting').length >= RULES.wishesEach) return `You have ${RULES.wishesEach} wishes waiting. Let somebody build one first.`;
        if (wishes.length >= RULES.wishes) return 'The wish tree has no branch left. Tell whoever looks after the town.';
        this.remember(p, now);
        const id = newId('w');
        this.ledger.record({ k: 'wish', at: now, wish: { id, spot, text, by: me, at: now, state: 'waiting', room: this.friends ? this.id : null, ...(this.desk && m.share === true ? { offered: true } : {}) } });
        return this.kept(p, id, t);
      }
      case 'phrase': {
        const n = whole(m.n, 0, PHRASES.length - 1);
        if (n === null) return 'That is not one of the phrases.';
        if (this.chat) { this.chat(p, PHRASES[n], true); return null; }
        this.everyone({ t: 'said', by: me, text: PHRASES[n]!, from: 'person' });
        return null;
      }
      case 'say': {
        const peer = typeof m.to === 'string' ? this.person(m.to) : null;
        if (m.to !== undefined && (!peer || p.held !== peer.me.id || peer.held !== me)) return 'Take each other\u2019s paw before typing.';
        if (this.chat) { this.chat(p, m.text, false, peer ?? undefined); return null; }
        if (m.to === undefined && !this.friends) return 'Typing works between friends who came by a link or while you hold a paw.';
        const text = readLine(m.text, RULES.lineLetters);
        if (!text) return `A message is 1 to ${RULES.lineLetters} letters.`;
        if (hasBadWords(text) || hasLink(text)) return 'Keep the words kind and leave links out.';
        const line: ToYou = { t: 'said', by: me, text, from: 'person' };
        if (peer) { if (!p.hidden.has(peer.me.id)) this.send(peer.client, line); this.send(p.client, line); }
        else this.everyone(line);
        return null;
      }
      case 'paw': {
        const to = typeof m.to === 'string' && m.to !== me ? this.person(m.to) : null;
        if (!to) return 'They are not here any more.';
        if (m.letGo === true || (m.yes === false && p.held === to.me.id)) { if (p.held === to.me.id) this.releasePaw(p); return null; }
        if (m.yes !== undefined && typeof m.yes !== 'boolean') return 'A paw is held out, taken or let go.';
        if (p.hidden.has(to.me.id)) return null;
        if (m.yes === undefined) p.heldOut = { to: to.me.id, until: now + 15_000 };
        else if (to.heldOut?.to === me && to.heldOut.until >= now) {
          to.heldOut = null;
          if (m.yes) {
            if (to.hidden.has(me)) return null;
            this.releasePaw(p); this.releasePaw(to);
            p.held = to.me.id; to.held = me;
            this.send(p.client, { t: 'meet-pair', with: to.me.id });
            this.send(to.client, { t: 'meet-pair', with: me });
          }
        } else return 'That paw is no longer held out.';
        this.send(to.client, { t: 'paw', from: me, ...(m.yes === undefined ? {} : { yes: m.yes }) });
        return null;
      }
      case 'coat': {
        const coat = readCoat(m.coat), read = m.name === null || m.name === p.me.name ? null : readName(m.name);
        if (!coat) return 'That coat has something in it the town does not know.';
        if (read && !read.ok) return read.why;
        const name = read ? read.name : p.me.name, chosen = read ? !isFriendlyName(name) : p.keeper.chosen;
        this.remember(p, now);
        this.ledger.record({ k: 'coat', at: now, by: me, coat, name, chosen });
        p.me.coat = coat; p.me.name = name;
        this.everyone({ t: 'coat', id: me, coat, name });
        return null;
      }
      case 'isle-act': return this.isleAct(p, m, now);
      case 'isle-earth': {
        const old = ownIsles(this.ledger.world, me).find(i => i.id === m.id && p.me.place === i.id), patch = readEarthPatch(m.patch);
        if (!old) return 'Stand on your island to shape its land.';
        if (!patch) return 'That dig is too large or unreadable.';
        // A packed bed is fixed length. Only the first cut or a changed list can grow it.
        if (!old.isle.earth?.dig || patch.springs || patch.dams) {
          const isle = { ...old.isle, earth: patchEarth(old.isle.earth, patch) };
          if (JSON.stringify(isle).length > ISLE_BYTES || !fitsIslands(this.ledger.world, me, isle, old.id)) return 'That island is too heavy to keep.';
        }
        const at = Math.max(now, old.at + 1); this.remember(p, now); p.wrote.set(old.id, at);
        this.ledger.stroke(me, old.id, patch, now, at); return null;
      }
      case 'isle-save': {
        const own = ownIsles(this.ledger.world, me), target = m.id ?? p.me.place;
        if (own.length && !own.some((i) => i.id === target && p.me.place === i.id)) return 'Stand on your island before changing it.';
        return this.isle(p, { ...m, ...(target ? { id: target } : {}) }, now);
      }
      case 'place': return this.place(p, m);
      case 'isle-link': {
        const { repo } = m;
        if (typeof repo !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/(?!\.+$)[a-z0-9._-]{1,100}$/i.test(repo)) return 'That should look like "somebody/some-repository", from github.com.';
        if (hasBadWords(repo)) return 'That name will not do for a light on the lake.';
        if (m.id !== undefined) { const i = ownIsles(this.ledger.world, me).find((i) => i.id === m.id); if (!i) return 'Only the owner can link this island.'; this.ledger.record({ k: 'isle-put', at: now, by: me, id: i.id, isle: i.isle, repo }); return this.kept(p, i.id, t); }
        this.remember(p, now);
        const id = this.ledger.world.links[me]?.id ?? newId('r');
        this.ledger.record({ k: 'link', at: now, by: me, id, repo });
        return this.kept(p, id, t);
      }
      case 'ping': {
        const at = within(m.at, -1e16, 1e16);
        if (at === null) return 'A ping carries the time it was sent.';
        this.send(p.client, { t: 'pong', at, now });
        return null;
      }
      default: return this.agentTalk(p, t, m);
    }
  }

  private agentTalk(p: Here, t: OwnerTalk['t'], m: Fields): string | null {
    let talk: OwnerTalk;
    if (t === 'agent-invite' || t === 'agent-home' || t === 'agent-remember') talk = { t };
    else if (t === 'agent-tell') {
      const text = readLine(m.text, 500), { pointing } = m;
      if (!text) return 'Say it in 1 to 500 letters.';
      if (pointing !== null && (typeof pointing !== 'string' || !/^[\w:-]{1,64}$/.test(pointing))) return 'I cannot tell what you are pointing at.';
      talk = { t, text, pointing };
    } else {
      const yes = t === 'agent-allow' ? m.meet : m.yes;
      if (typeof yes !== 'boolean') return 'That needs a yes or a no.';
      if (t === 'agent-allow') talk = { t, meet: yes };
      else if (t === 'agent-mine') talk = { t, yes };
      else if (typeof m.id === 'string' && m.id.length < 40) talk = { t, id: m.id, yes };
      else return 'That suggestion is gone.';
    }
    if (this.door) return this.door.heard(this, p.me.id, talk);
    this.send(p.client, { t: 'agent', state: 'none' });
    return 'Your AI can only join the live town. This copy is running alone on your device.';
  }

  // ------------------------------------------------------------ remembering people

  private atHome(p: Here, m: Fields, now: number): string | null {
    if (p.me.place) return 'Sail back to the valley to see the homes.';
    const homes = this.ledger.homes, id = p.me.id;
    if (m.action === 'open') {
      homes.view(id, p.hidden, message => {
        this.send(p.client, message);
        if (message.t !== 'home-row' || m.travel !== true) return;
        const lot = LOTS.find(l => l.id === message.lot);
        if (!lot) return;
        const x = lot.x + Math.sin(lot.yaw) * 6, z = lot.z + Math.cos(lot.yaw) * 6;
        const at: P3 = [x, groundHeight(x, z), z];
        p.me.at = at; p.me.yaw = lot.yaw + Math.PI; p.reach = Infinity; p.moved = true;
        this.send(p.client, { t: 'home-land', at, yaw: p.me.yaw });
      }, now, m);
      return null;
    }
    if (m.action === 'starter' || m.action === 'copy') this.remember(p, now);
    return homes.act(id, p.me.name, m, now, m.action === 'report' ? this.household(p.client) : '');
  }

  private quest(p: Here, m: Fields, now: number): string | null {
    if (p.me.place) return null;
    const { client, me } = p, folk = this.folk.sim;
    return this.ledger.quests.act(me.id, me.name, me.at, me.yaw, me.mode, m, now, { send: (news) => { if (this.people.get(client) === p) this.send(client, { t: 'quest', ...news }); }, folk: () => (me.place ? [] : folk.folk.map((f) => f.at)), pause: (i, seconds) => folk.pause(i, seconds),
      room: this.friends ? this.id : null, house: () => this.household(client), known: () => this.known(p.keeper),
      remember: () => { if (!this.known(p.keeper)) try { this.remember(p, this.now()); } catch { return false; } return true; } });
  }

  private known(k: Keeper): boolean { return k.id in this.ledger.world.people; }
  /** Nothing is written about a visitor until they do something that lasts. */
  private remember(p: Here, now: number): void {
    if (this.known(p.keeper)) return;
    if (Object.keys(this.ledger.world.people).length >= RULES.beavers) throw new Error('The town knows as many beavers as it can.');
    this.ledger.record({ k: 'person', at: now, keeper: p.keeper });
    this.ledger.homes.known(p.me.id, now);
    p.keeper = this.ledger.world.people[p.me.id]!;
  }
  private kept(p: Here, id: string, what: string): null { this.send(p.client, { t: 'kept', id, what }); return null; }

  // ------------------------------------------------------------ moving and slapping

  private move(p: Here, m: Fields, now: number): string | null {
    const at = Array.isArray(m.at) && m.at.length === 3 ? m.at : [];
    return this.step(p, at, m.yaw, m.mode, m.vy, m.pitch ?? 0, now, now);
  }
  /** Several steps at once. Each is judged at the moment it was taken, one after the other. */
  private path(p: Here, m: Fields, now: number): string | null {
    if (!Array.isArray(m.p) || !m.p.length || m.p.length > STEPS_AT_ONCE) return `A path has 1 to ${STEPS_AT_ONCE} steps.`;
    let why: string | null = null;
    for (const s of m.p as unknown[]) {
      const [ms, x, y, z, yaw, mode, vy, pitch] = Array.isArray(s) ? (s as unknown[]) : [], ago = within(ms, 0, 4000);
      why = ago === null ? 'I lost track of where you are. Take a step and I will find you.' : this.step(p, [x, y, z], yaw, mode, vy, pitch ?? 0, now, Math.max(p.movedAt, now - ago)) ?? why;
    }
    return why;
  }
  private step(p: Here, place: unknown[], turned: unknown, how: unknown, rise: unknown, tilt: unknown, now: number, then: number): string | null {
    const at = [within(place[0], -360, 360), within(place[1], -120, 330), within(place[2], -140, 700)];
    const yaw = within(turned, -1e4, 1e4), vy = within(rise, -1e4, 1e4), mode = MODES.find((q) => q === how);
    if (at.includes(null) || yaw === null || vy === null || !mode) return 'I lost track of where you are. Take a step and I will find you.';
    const from = p.me.at, to = at as P3, by = (q: readonly number[], r: number) => Math.hypot(q[0]! - to[0], q[1]! - to[1], q[2]! - to[2]) < r;
    // Shortcuts are real: the stair past the ride, a boat coming home, a friend pulling you along by the paw.
    if (Math.hypot(to[0] - from[0], to[2] - from[2]) > 6 && (SHORTCUTS.some((s) => by(s, 2.5)) || this.nest.shortcut(p.me.id, then, from, p.me.mode, to, mode) || [...this.people.values()].some((o) => o !== p && by(o.me.at, 3)))) p.reach = Infinity;
    p.reach = Math.min(p.reach === Infinity ? Infinity : 1, p.reach + (then - p.movedAt) / 1000);
    p.movedAt = then;
    const pace = mode === 'glide' && to[1] > from[1] && this.nest.lifts(to[0], to[2], then) ? { flat: 36, up: 13, down: 64 } : paceOf(mode, to);
    const cost = p.me.place ? costOf(from, to, pace) : this.carried(p, to, mode, then) ? 0 : costOf(from, to, pace), part = cost > p.reach ? p.reach / cost : 1;
    p.reach = p.reach === Infinity ? 1 : p.reach - cost * part;
    if (Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) * part > 0.01) p.stepped = true;
    p.me.at = [round(from[0] + (to[0] - from[0]) * part, 100), round(from[1] + (to[1] - from[1]) * part, 100), round(from[2] + (to[2] - from[2]) * part, 100)];
    p.me.yaw = round(Math.atan2(Math.sin(yaw), Math.cos(yaw)), 100); p.me.mode = mode;
    p.moved = true;
    p.vy = round(clamp(vy, -64, 64), 100);
    if (!p.me.place) { this.ledger.quests.moved(p.me.id, p.me.at, p.me.yaw, mode, then); this.nest.stepped(p.me.id, p.me.at); }
    const pitch = within(tilt, -1000, 1000);
    if (pitch === null) { this.flops.forget(p.me.id); return null; }
    this.pitches.set(p.me.id, pitch);
    if (p.me.place) this.flops.forget(p.me.id);
    else {
      const flop = this.flops.observe(p.me.id, p.me.name, p.me.at, mode, pitch, then, !this.standingOn('B').some(id => id !== p.me.id), p.me.yaw);
      if (flop) {
        this.folk.sim.fright(flop.x, flop.z, true);
        const judge = this.gestures.flop(flop, now);
        for (const q of this.people.values()) if (q !== p && this.gestures.onBank(q.me)) this.send(q.client, judge);
      }
      if (flop) this.everyone({ t: 'ripple', flat: flop.flat, ripple: this.sim.splash(p.me.id, flop.x, flop.z, this.beat(), Math.min(2.4, flop.height / 12 * (0.3 + flop.flat * 0.7))) });
    }
    return null;
  }

  /** On the arc of a sling they really sat in, or on the cloud. Whoever holds their paw is on it too. */
  private carried(p: Here, to: P3, mode: Mode, then: number): boolean {
    const friend = p.held ? this.person(p.held) : null, shot = mode === 'fling' ? this.leak.thrown(p.me.id, then) : null;
    if (shot) p.thrown = shot;
    if (mode !== 'fling') p.thrown = null;
    if (mode !== 'drift') p.drift = null;
    if (this.nest.holds(to, p.me.at)) return true;
    if (mode === 'fling') {
      if (!p.thrown) { const q = p.me.mode === 'nest' ? slingNear(p.me.at[0], p.me.at[2], 5) : friend?.thrown?.q; if (q) p.thrown = { q, at: p.me.mode === 'nest' ? then : friend!.thrown!.at }; }
      const { q, at } = p.thrown ?? { q: null, at: 0 };
      if (!q || !onThrow(q, to)) return false;
      // No faster along it than it throws, with room for a slow line.
      const far = flat(q.to[0] - q.from[0], q.to[2] - q.from[2]);
      return flat(to[0] - q.from[0], to[2] - q.from[2]) < far * ((then - at) / 1000 + 1.4) / q.time + 6;
    }
    if (mode === 'drift') {
      p.drift ??= { from: p.me.at, at: then };
      return then - p.drift.at < 11_000 && flat(to[0] - p.drift.from[0], to[2] - p.drift.from[2]) < 130;
    }
    return false;
  }

  private slap(p: Here, m: Fields): string | null {
    const x = within(m.x, -40, 40), z = within(m.z, -40, 40), claimed = within(m.beat, -1e9, 1e9), hold = within(m.hold, 0, 60), off = within(m.off, 0, 60), { stump } = m;
    if (x === null || z === null || claimed === null || hold === null || off === null || (stump !== null && stump !== 'A' && stump !== 'B')) return 'That slap missed. Try it again.';
    const beat = this.beat(), then = clamp(claimed, beat - 0.6, beat + 0.6), [px, , pz] = p.me.at;
    if (stump === null) {
      if (!inPond(x, z, 0.8)) return 'That slap needs water under it.';
      if (flat(px - x, pz - z) > 12) return 'You are too far from there to slap it.';
      this.folk.sim.fright(x, z, true);
      this.everyone({ t: 'ripple', ripple: this.sim.splash(p.me.id, round(x, 100), round(z, 100), then, slapStrength(hold, 0, then - Math.round(then))) });
      return null;
    }
    const [sx, sz] = stumpAt(stump);
    if (flat(px - sx, pz - sz) > 4) return 'You are too far from that stump.';
    const first = !p.keeper.slapped, wave = this.sim.slap({ by: p.me.id, stump, beat: then, hold, off }, first);
    if (!wave) return null;
    this.folk.sim.fright(x, z);
    this.everyone({ t: 'wave', wave });
    if (first) {
      // A slap alone is no reason to write a visitor down. If they keep nothing, their next first slap is a first again.
      p.keeper.slapped = true;
      if (this.known(p.keeper) && !this.ledger.full(this.now())) this.ledger.record({ k: 'slapped', at: this.now(), by: p.me.id });
    }
    return null;
  }

  /** Slaps a companion has promised for later, instead of any it promised before. */
  plan(person: string, slaps: { beat: number; stump: Stump; hold: number }[]): void {
    this.unplan(person);
    this.planned.push(...slaps.map((s) => ({ ...s, by: person })));
    this.planned.sort((a, b) => a.beat - b.beat);
  }
  unplan(person: string): void { this.planned = this.planned.filter((s) => s.by !== person); }
  /** Close enough to the pond for a companion at their shoulder to reach it. */
  nearPond(person: string): boolean { const p = this.person(person); return !!p && flat(p.me.at[0], p.me.at[2]) < 18; }

  /** Call often: twenty times a second or more keeps arrivals crisp. */
  tick(): void {
    const now = this.now(), beat = beatAt(now, this.zero);
    this.folk.tick(now);
    this.leak.tick(now);
    try { this.ledger.tick(now); } catch (error) { if (now > this.nextGrumble) { this.nextGrumble = now + 10_000; console.error(error); } }
    const ready = this.flops.step(now), duskBest = this.flops.atBell(now);
    if ((duskBest !== null) !== this.duskBoard) {
      this.duskBoard = duskBest !== null;
      this.everyone({ t: 'flops', flop: null, best: duskBest ?? this.flops.best, dusk: this.duskBoard });
    }
    for (const flop of ready) {
      this.everyone({ t: 'flops', flop, best: duskBest ?? this.flops.best, dusk: this.duskBoard });
      if (this.flops.best.includes(flop)) for (const tell of this.ledger.moments) tell(flop.by, flop);
    }
    while (this.planned[0] && this.planned[0].beat <= beat) {
      const s = this.planned.shift()!;
      if (beat - s.beat > 1 || !this.nearPond(s.by)) continue;
      const wave = this.sim.slap({ ...s, off: 0 });
      if (wave) this.everyone({ t: 'wave', wave });
    }
    for (const wave of this.sim.waves) if (beat >= wave.at + CROSS && !this.onStump.has(wave.id)) this.onStump.set(wave.id, this.standingOn(other(wave.from)));
    for (const a of [...this.sim.rippleArrivals(beat), ...this.sim.step(beat)]) {
      const who = this.onStump.get(a.wave.id) ?? this.standingOn(a.stump);
      this.onStump.delete(a.wave.id);
      this.everyone({ t: 'arrive', a, who });
      // Old Plonk sits on the far stump whenever nobody else does.
      const hat = a.stump === 'B' && !who.length ? this.standing(PLONK, '') : null;
      if (hat) this.ledger.plonkThrown(hat.id);
    }
    if (now - this.lastMoves < TICK) return;
    this.lastMoves = now;
    for (const p of this.people.values()) if (p.isleLater.size && p.allow.get('isle-save')!.take(now)) this.saveLater(p);
    this.tellSteps(now);
  }
  /** Who took which step, to whoever is close enough to care: beside them at once, at a distance now and then, far away once in two seconds.
   * Everybody in one square of the valley is sent the same message, so it is written out once. */
  private tellSteps(now: number): void {
    const tick = ++this.ticks, all = [...this.people.values()];
    for (const p of all) if (p.moved) { p.moved = false; p.movedIn = tick; }
    if (tick % 4 === 0) this.setPaces(all);
    const recent = all.filter((p) => p.movedIn > tick - RATE.far && p.movedIn > 0);
    if (!recent.length) return;
    const rows = new Map(recent.map((p) => { const ago = Math.round((now - p.movedAt) / 10) * 10; const row: Extract<ToYou, { t: 'moves' }>['m'][number] = [p.me.id, ...p.me.at, p.me.yaw, MODES.indexOf(p.me.mode), p.vy, this.pitches.get(p.me.id) ?? 0];
      if (ago > 0) row.push(ago);
      return [p, { cell: cellOf(p.me.at[0], p.me.at[2]), row }] as const;
    }));
    const said = new Map<string | number, Extract<ToYou, { t: 'moves' }> | null>();
    for (const p of all) {
      // An island is small, and everybody on it sees everybody.
      const place = p.me.place ?? null, key = place ?? cellOf(p.me.at[0], p.me.at[2]);
      let words = said.get(key);
      if (words === undefined) {
        const m = recent.filter((q) => {
          if ((q.me.place ?? null) !== place) return false;
          const rate = typeof key === 'string' ? RATE.close : rateOf(cellGap(key, rows.get(q)!.cell));
          return q.movedIn > tick - rate && due(tick, rate, typeof key === 'string' ? 0 : key);
        }).map((q) => rows.get(q)!.row);
        said.set(key, (words = m.length ? { t: 'moves', m } : null));
      }
      if (words) this.send(p.client, words);
    }
  }
  /** Tell each browser how often its steps are worth sending. */
  private setPaces(all: Here[]): void {
    for (const p of all) {
      let near = Infinity;
      for (const q of all) if (q !== p && (q.me.place ?? null) === (p.me.place ?? null)) near = Math.min(near, flat(q.me.at[0] - p.me.at[0], q.me.at[2] - p.me.at[2]));
      const every = p.me.place ? (near < Infinity ? SEND.close : SEND.alone) : paceFor(p.me.at[0], p.me.at[2], near, p.every);
      if (every !== p.every) { p.every = every; this.send(p.client, { t: 'pace', every }); }
    }
  }
  private releasePaw(p: Here): void {
    const id = p.held;
    if (!id) return;
    const other = this.person(id);
    p.held = null;
    this.send(p.client, { t: 'meet-pair', with: null });
    if (other?.held === p.me.id) { other.held = null; this.send(other.client, { t: 'meet-pair', with: null }); }
  }

  /** Whatever they held or sat on in the valley is free again, and so is whoever stood in their paw. */
  private outOfValley(p: Here): void { this.ledger.quests.putDown(p.me.id, this.now()); this.nest.away(p.me.id); }

  private goTo(p: Here, target: unknown): string | null {
    const o = typeof target === 'string' ? this.person(target) : null;
    if (!o || o === p || p.hidden.has(o.me.id) || o.hidden.has(p.me.id)) return 'They are not here any more.';
    const where = o.me.place ?? null;
    const kept = where && Object.entries(this.ledger.world.isles).find(([, entry]) => entry.id === where);
    if (kept && (kept[1].by ?? kept[0]) !== p.me.id && offLake(this.ledger.world, kept[1].id)) return 'That island is off the lake for now.';
    const isle = kept ? kept[1].isle : where ? townIsle(where) : null;
    if (where && (!isle || (kept && !islandDoor(isle.door, (kept[1].by ?? kept[0]) === p.me.id, this.friends)))) return 'That island\u2019s door is closed.';
    if (o.me.mode === 'hold' || o.me.mode === 'ride') return 'They are still in the flume.';
    const landing = landingBeside(o.me, [...this.people.values()].filter(q => q !== p && (q.me.place ?? null) === where).map(q => q.me.at), isle);
    if (!landing) return 'There is nowhere to land beside them right now.';
    // The approved destination and its door are decided together on this tick.
    if ((p.me.place ?? null) !== where) {
      this.ledger.finishEarth(p.me.id);
      if (where) this.outOfValley(p);
      p.me.place = where; p.isle = isle;
      this.showPlaces(p, true);
    }
    p.me.at = landing.at; p.me.yaw = landing.yaw; p.me.mode = 'air'; p.vy = 0; p.moved = true; p.thrown = p.drift = null;
    if (!where) this.nest.stepped(p.me.id, landing.at);
    this.flops.forget(p.me.id);
    this.send(p.client, { t: 'meet-trip', to: o.me.id, where, ...landing, ...(isle ? { isle } : {}) });
    this.send(o.client, { t: 'meet-coming', by: p.me.id });
    return null;
  }

  /** Somebody came by a "Come to me" link: beside whoever made it, or on the spot where they stood if they have gone. */
  bring(client: string, by: string, spot: { at: P3; yaw: number } | null): string | null {
    const p = this.people.get(client);
    if (!p) return 'Say hello first.';
    if (this.goTo(p, by) === null) return null;
    const landing = spot && landingBeside(spot, [...this.people.values()].filter((q) => q !== p && !q.me.place).map((q) => q.me.at), null);
    if (!landing) return 'There is nowhere to land there right now.';
    p.me.at = landing.at; p.me.yaw = landing.yaw; p.me.mode = 'air'; p.vy = 0; p.moved = true; p.reach = Infinity;
    this.send(client, { t: 'meet-trip', to: by, where: null, ...landing });
    return null;
  }

  private place(p: Here, m: Fields): string | null {
    const { where } = m;
    if (where !== null && (typeof where !== 'string' || !/^[\w@:/.~-]{1,160}$/.test(where))) return 'I do not know that place.';
    if (where === AWAY) return 'I do not know that place.';
    if (typeof where === 'string' && /^i[a-z0-9]{10}$/.test(where) && !Object.values(this.ledger.world.isles).some((i) => i.id === where)) return 'That island is no longer on the lake.';
    // An island somebody made may say anything, so it only travels between friends.
    const saved = Object.entries(this.ledger.world.isles).find(([, i]) => i.id === where);
    if (saved && (saved[1].by ?? saved[0]) !== p.me.id && (saved[1].isle.door === 'me' || offLake(this.ledger.world, saved[1].id))) return saved[1].isle.door === 'me' ? 'That island is only for its owner.' : 'That island is off the lake for now.';
    const isle = where && this.friends && saved?.[1].isle.door !== 'me' ? saved?.[1].isle ?? (m.isle && JSON.stringify(m.isle).length < ISLE_BYTES ? readIsle(m.isle) : null) : null;
    if (where !== p.me.place) this.ledger.finishEarth(p.me.id);
    if (where) this.outOfValley(p);
    p.me.place = where; p.isle = isle; p.reach = Infinity;
    this.showPlaces(p, true);
    return null;
  }
  private standingOn(stump: Stump): string[] {
    const [x, z] = stumpAt(stump);
    return [...this.people.values()].filter(({ me }) => !me.place && flat(me.at[0] - x, me.at[2] - z) <= RULES.stand && me.at[1] < POND.rim + 1 && !['air', 'flail', 'ride'].includes(me.mode)).map((p) => p.me.id);
  }

  /** Where somebody is, as far as this other person may know. An island with its door shut, or one kept for people with a link, is only "away". */
  private placeFor(p: Here, to: Here): { where: string | null; isle?: Isle } {
    const where = p.me.place ?? null;
    if (where === null || p === to) return { where };
    const kept = Object.values(this.ledger.world.isles).find((i) => i.id === where), door = kept?.isle.door ?? p.isle?.door ?? (where.startsWith('own:') ? 'me' : where.startsWith('gh:') ? 'link' : 'open');
    if (door === 'me' || (kept && offLake(this.ledger.world, kept.id))) return { where: AWAY };
    if (door === 'link' && !this.friends && to.me.place !== where) return { where: AWAY };
    return { where, ...(this.friends && p.isle ? { isle: p.isle } : {}) };
  }
  private seenBy(p: Here, to: Here): Person { const { where } = this.placeFor(p, to); to.knows.set(p.me.id, where); return { ...p.me, place: where }; }
  private tellPlace(to: Here, p: Here, always = false): void {
    const place = this.placeFor(p, to);
    if (!always && (to.knows.get(p.me.id) ?? null) === place.where) return;
    to.knows.set(p.me.id, place.where);
    this.send(to.client, { t: 'place', id: p.me.id, ...place });
  }
  /** Somebody moved, or a door opened or closed: put right what everyone knows about them, and what they know about everyone. */
  private showPlaces(p: Here, always = false): void { for (const o of this.people.values()) if (o !== p) { this.tellPlace(o, p, always); this.tellPlace(p, o); } }
  /** Off an island and back to town, with a reason. */
  private sendHome(p: Here, why: string): void {
    p.me.place = null; p.isle = null; p.reach = Infinity;
    this.send(p.client, { t: 'isle-home', why });
    this.showPlaces(p, true);
  }
  /** Somebody has been forgotten. Nothing this room still holds in its head may name them. */
  erased(person: string): void {
    this.showTogether();
    this.leak.erase(person); this.flops.erase(person); this.pitches.delete(person); this.unplan(person); this.gestures.leave(person);
    for (const q of this.people.values()) { q.knows.delete(person); q.hidden.delete(person); }
    const dusk = this.flops.atBell(this.now());
    this.everyone({ t: 'flops', flop: null, best: dusk ?? this.flops.best, dusk: dusk !== null });
  }

  // ------------------------------------------------------------ making things that last

  /** Why this person may not fill this slot, or null if they may. Their agents count as them. */
  logRule(person: string, slot: number): string | null {
    const { rim, full } = this.ledger.world, mine = rim.filter((l) => l.by === person);
    if (full !== null) return 'This ring is full and about to go up the tree. A fresh one opens in a moment.';
    if (rim.some((l) => l.slot === slot)) return 'Someone got there first. The log is still in your paws.';
    if (mine.some((l) => l.slot === facing(slot))) return 'That one sounds with yours. Someone else has to fill it.';
    return mine.length >= RULES.logsEach ? 'You have two logs in this ring already. The rest of it is for other people.' : null;
  }
  private log(p: Here, m: Fields, now: number): string | null {
    const slot = whole(m.slot, 0, SLOTS - 1), shape = readLog(m.log);
    if (slot === null) return `The rim has ${SLOTS} places, 0 to ${SLOTS - 1}.`;
    if (!shape) return `A log needs v: 1, a cut of ${RINGS} numbers from 20 to 100, and a wood from 0 to 5.`;
    const why = this.logRule(p.me.id, slot);
    if (why) return why;
    this.remember(p, now);
    const id = newId('l');
    this.ledger.record({ k: 'log', at: now, log: { id, slot, log: shape, by: p.me.id, mark: p.keeper.mark, at: now } });
    return this.kept(p, id, 'log');
  }

  /** Why this may not stand here, or null if it may. `from` is what it replaces, if anything is standing there. */
  thingRule(person: string, spot: string, thing: Thing, from?: string): string | null {
    const now = this.standing(spot, person);
    if (now && !from) return spot === PLONK ? 'Old Plonk is wearing something new. Have a look at it first.' : 'Something stands there already. You can carry on with it, or find an empty spot.';
    if (now ? now.id !== from : from) return 'Someone changed it while you were working. Have a look at theirs first.';
    return tooBig(thing, spot);
  }
  /** The AI whose suggestion somebody has just said yes to. Only the room's own door for AIs sets it, so nobody can put a name there by hand. */
  private helper: string | null = null;
  helped(name: string, client: string, ask: ToRoom): string | null { this.helper = name; try { return this.handle(client, ask); } finally { this.helper = null; } }
  private madeHow(m: Fields): Pick<Piece, 'how' | 'ai'> {
    if (this.helper) { const name = readName(this.helper); return { how: 'ai', ...(name.ok ? { ai: name.name } : {}) }; }
    return m.how === 'words' || m.how === 'ai' || m.how === 'hands' ? { how: m.how } : {};
  }
  private thing(p: Here, m: Fields, kind: 'thing' | 'hat', now: number): string | null {
    const spot = kind === 'hat' ? PLONK : SPOTS.find((s) => s.id === m.spot)?.id;
    if (!spot) return 'There is no such spot in town.';
    const read = readThing(m.thing);
    if (!read.ok) return read.why;
    if (kind === 'thing' && this.id !== 'alone' && SPOTS.filter((s) => s.id !== spot && this.standing(s.id, p.me.id)?.by === p.me.id).length >= RULES.thingsEach) return `You have ${RULES.thingsEach} things standing in town. Change one of those, or leave the other spots for somebody else.`;
    if (read.thing.kind !== kind) return kind === 'hat' ? 'Old Plonk only wears hats. "kind" should be "hat".' : 'Hats go on heads. "kind" should be "thing" to stand in town.';
    const before = this.standing(spot, p.me.id), from = kind === 'hat' ? before?.id : typeof m.from === 'string' ? m.from : undefined, why = this.thingRule(p.me.id, spot, read.thing, from);
    if (why) return why;
    this.remember(p, now);
    const rings = before ? [...before.rings.filter((r) => r.by !== before.by), { by: before.by, mark: before.mark }].slice(-24) : [], id = newId('t');
    this.ledger.record({ k: 'piece', at: now, piece: { id, spot, thing: read.thing, by: p.me.id, mark: p.keeper.mark, at: now, ...(before ? { from: before.id } : {}), ...this.madeHow(m), rings, state: !this.desk && looksFine(read.thing) ? 'shown' : 'waiting', room: this.friends ? this.id : null } });
    return this.kept(p, id, kind === 'hat' ? 'plonk-hat' : 'thing');
  }

  private undo(p: Here, m: Fields, now: number): string | null {
    const w = this.ledger.world, mine = [...w.rim, ...w.bands.flatMap((b) => b.logs), ...Object.values(w.pieces).flat()].filter((q) => q.by === p.me.id && w.verdicts[q.id] !== 'undone');
    const piece = mine.find((q) => q.id === m.id), last = mine.reduce((a, b) => (b.at >= a.at ? b : a), mine[0]!);
    if (!piece) return 'You can only take back something you made yourself.';
    if (piece !== last) return 'Only the last thing you made can be taken back.';
    if (now - piece.at > RULES.undoMs) return 'That was more than ten minutes ago. It belongs to the town now.';
    if ('slot' in piece && !w.rim.includes(piece)) return 'It has gone up the tree with its ring, and there it stays.';
    this.ledger.record({ k: 'undo', at: now, by: p.me.id, id: piece.id });
    return this.kept(p, piece.id, 'undo');
  }

  private report(p: Here, m: Fields, now: number): string | null {
    const w = this.ledger.world, id = typeof m.id === 'string' ? m.id : '', piece = pieceById(w, id) ?? logById(w, id), isle = piece ? undefined : onLake(w).find((i) => i.id === id);
    if (isle) {
      if (isle.by === p.me.id) return 'That one is yours. You can close its door instead.';
      if (w.reports[id]?.includes(p.me.id)) return 'You have reported that already.';
      this.remember(p, now);
      this.ledger.record({ k: 'report', at: now, by: p.me.id, id });
      return this.kept(p, id, 'report');
    }
    if (!piece) return 'I cannot find that one. It may have gone already.';
    if (piece.by === RIVER) return 'That one came with the river.';
    if (piece.by === p.me.id) return 'That one is yours. You can take it back instead.';
    if (w.reports[id]?.includes(p.me.id)) return 'You have reported that already. You will not see it again.';
    this.remember(p, now);
    this.ledger.record({ k: 'report', at: now, by: p.me.id, id, ...(this.desk && 'room' in piece && piece.room === null ? { desk: true } : {}) });
    return this.kept(p, id, 'report');
  }

  private saveLater(p: Here): void {
    const key = p.isleLater.keys().next().value;
    const m = key ? p.isleLater.get(key) : null;
    if (key) p.isleLater.delete(key);
    if (!m) return;
    try { const why = this.isle(p, m, this.now()); if (why) this.no(p.client, 'isle-save', why); } catch (error) { console.error(error); }
  }
  private isle(p: Here, m: Fields, now: number): string | null {
    if (bytesOf(m.isle ?? null) > ISLE_BYTES) return 'That island is too heavy to keep.';
    const isle = readIsle(m.isle);
    if (!isle) return 'That is not an island I can read. It needs "v": 1.';
    const crowd = tooBusy(sentThings(m.isle));
    if (crowd) return crowd;
    if (bytesOf(isle) > ISLE_BYTES) return 'The island has grown too heavy to keep. Take a few things off it and try again.';
    if (isle.door === 'open' && [isle.name, ...isle.things.map((t) => t.thing.name)].some((n) => hasBadWords(n) || hasLink(n))) return 'Something on the island has a name that will not do with the door open. Rename it, or close the door.';
    this.remember(p, now);
    const w = this.ledger.world, old = ownIsles(w, p.me.id).find((i) => i.id === m.id) ?? (m.id === undefined ? ownIsles(w, p.me.id).find((i) => i.id === p.me.place) : undefined);
    if (m.id !== undefined && !old) return 'Only the owner can change this island.';
    if (!old && ownIsles(w, p.me.id).length >= 8) return 'You have eight islands. Download one as a file or delete one to make room.';
    // Somebody changed it from another window since this one last looked. Keep both.
    if (old && m.base !== undefined && m.base !== old.at && p.wrote.get(old.id) !== old.at) return this.isleAct(p, { action: 'new', isle }, now);
    if (!fitsIslands(w, p.me.id, isle, old?.id)) return 'Your islands together are too heavy. Download one as a file or make it smaller.';
    const id = old?.id ?? newId('i');
    const at = Math.max(now, (old?.at ?? 0) + 1);
    p.wrote.set(id, at);
    this.ledger.record({ k: 'isle-put', at, by: p.me.id, id, isle, ...(old?.repo ? { repo: old.repo } : {}) });
    return this.kept(p, id, 'isle-save');
  }

  private isleAct(p: Here, m: Fields, now: number): string | null {
    const w = this.ledger.world, own = ownIsles(w, p.me.id), old = own.find((i) => i.id === m.id);
    if (m.action === 'new') {
      if (own.length >= 8) return 'You have eight islands. Download one as a file or delete one to make room.';
      const isle = readIsle(m.isle);
      if (!isle || bytesOf(m.isle) > ISLE_BYTES || bytesOf(isle) > ISLE_BYTES || hasBadWords(isle.name) || hasLink(isle.name) || (isle.door === 'open' && isle.things.some((t) => hasBadWords(t.thing.name) || hasLink(t.thing.name)))) return 'That island needs a readable file and a kind name.';
      const crowd = tooBusy(sentThings(m.isle));
      if (crowd) return crowd;
      if (!fitsIslands(w, p.me.id, isle)) return 'Your islands together are too heavy. Download one as a file or make it smaller.';
      const crowded = this.ledger.full(now, isle);
      if (crowded) return crowded;
      const id = typeof m.id === 'string' && /^i[a-z0-9]{10}$/.test(m.id) ? m.id : newId('i');
      if ([...Object.values(w.isles), ...Object.values(w.removed)].some((i) => i.id === id)) return 'That island already exists.';
      this.remember(p, now); p.wrote.set(id, now); this.ledger.record({ k: 'isle-put', at: now, by: p.me.id, id, isle, fresh: true });
      return this.kept(p, id, 'isle-act');
    }
    if (m.action === 'restore') {
      const gone = removedIsle(w, p.me.id, now);
      if (!gone || gone.id !== m.id) return 'There is no island to bring back.';
      if (own.length >= 8) return 'You have eight islands. Make room before bringing this one back.';
      if (!fitsIslands(w, p.me.id, gone.isle, gone.id)) return 'Your islands together are too heavy to bring this one back.';
      this.ledger.record({ k: 'isle-restore', at: now, by: p.me.id, id: gone.id });
      return this.kept(p, gone.id, 'isle-act');
    }
    if (!old) return 'Only the owner can change this island.';
    if (m.action === 'copy') return this.isleAct(p, { action: 'new', isle: { ...old.isle, door: old.isle.door === 'open' ? 'link' : old.isle.door } }, now);
    if (m.action === 'door') { if (!['me', 'link', 'open'].includes(String(m.door))) return 'Choose who can come.'; return this.isle(p, { id: old.id, isle: { ...old.isle, door: m.door } }, now); }
    if (m.action === 'rename') {
      const name = readLine(m.name, 40);
      if (!name || hasBadWords(name) || hasLink(name)) return 'An island needs a kind name, up to 40 letters.';
      return this.isle(p, { id: old.id, isle: { ...old.isle, name } }, now);
    }
    if (m.action !== 'delete') return 'I do not know that island tool.';
    this.ledger.record({ k: 'isle-delete', at: now, by: p.me.id, id: old.id });
    return this.kept(p, old.id, 'isle-act');
  }

  // ------------------------------------------------------------ what each person sees

  private sees(piece: Piece, person: string): boolean {
    const w = this.ledger.world, verdict = w.verdicts[piece.id];
    if (verdict === 'undone' || verdict === 'hidden' || w.reports[piece.id]?.includes(person)) return false;
    return piece.state === 'shown' || piece.by === person || (this.friends && piece.room === this.id);
  }
  /** The newest version in a spot that this person can see. */
  standing(spot: string, person: string): Piece | null { return this.ledger.world.pieces[spot]?.findLast((p) => this.sees(p, person)) ?? null; }
  thingsFor(person: string): TownThing[] {
    return Object.keys(this.ledger.world.pieces).flatMap((spot) => { const p = this.standing(spot, person); return p ? [this.dressThing(p)] : []; });
  }
  private dressThing({ room, ...piece }: Piece): TownThing {
    const w = this.ledger.world, here = this.friends && room === this.id;
    return { ...piece, state: here ? 'shown' : piece.state, maker: nameOf(w, piece.by), rings: piece.rings.map((r) => ({ ...r, maker: nameOf(w, r.by) })) };
  }
  dressLog(log: RimLog, person: string): RimLog {
    const w = this.ledger.world, plain = log.plain || w.verdicts[log.id] === 'hidden' || w.reports[log.id]?.includes(person);
    return { ...log, maker: nameOf(w, log.by), ...(plain ? { log: plainLog(log.log.wood), plain: true } : {}) };
  }
  private dressBand(band: Band, person: string): Band { return { ...band, logs: band.logs.map((l) => this.dressLog(l, person)) }; }
  private dressWish(wish: KeptWish, person: string): Wish { return wishFor(wish, person, this.friends ? this.id : null); }
  private islesFor(person: string): IsleCard[] {
    const { isles, links } = this.ledger.world, cards: (IsleCard & { at: number })[] = [];
    for (const [key, entry] of Object.entries(isles)) { const { id, isle, at } = entry, by = entry.by ?? key; if ((isle.door === 'open' && (by === person || !offLake(this.ledger.world, id))) || (by === person && isle.door === 'link')) cards.push({ id, name: isle.name, by, hue: hueOf(isle.land.color), seed: isle.seed, what: isleWords(isle), door: isle.door, ...(entry.repo ? { repo: entry.repo } : {}), maker: nameOf(this.ledger.world, by), at }); }
    for (const [by, { id, repo, at }] of Object.entries(links)) if (by === person || !offLake(this.ledger.world, id)) cards.push({ id, name: repo.split('/')[1]!.slice(0, 40), by, hue: parseInt(sha256(repo).slice(0, 4), 16) % 360, seed: parseInt(sha256(repo).slice(4, 11), 16), what: 'an island kept on GitHub', repo, door: 'open', maker: nameOf(this.ledger.world, by), at });
    // Yours always. Then the newest, with room kept for those that have been there a while and never more than twenty that live elsewhere.
    cards.sort((a, b) => b.at - a.at);
    const mine = cards.filter((c) => c.by === person), others = cards.filter((c) => c.by !== person), away = others.filter((c) => c.id.startsWith('r')).slice(0, 20), here = others.filter((c) => !c.id.startsWith('r'));
    const seen = new Map<string, number>(), few = here.filter((c) => { const n = (seen.get(c.by) ?? 0) + 1; seen.set(c.by, n); return n <= 3; });
    return [...mine, ...few.slice(0, 35), ...few.slice(35).slice(-20), ...away].map(({ at: _, ...card }) => card);
  }

  /** Something in the shared memory changed. Show each person what is different for them. */
  heard(f: Fact): void {
    const w = this.ledger.world;
    if (COUNTS.has(f.k)) this.showTogether(f);
    this.sim.logs = w.rim.length;
    const whose = f.k === 'log' ? f.log.by : f.k === 'wish' ? f.wish.by : f.k === 'wish-is' ? w.wishes.find((q) => q.id === f.id)?.by : f.k === 'isle' || f.k === 'isle-put' || f.k === 'isle-delete' || f.k === 'isle-restore' || f.k === 'link' ? f.by : null;
    for (const p of this.people.values()) if (p.me.id === whose || f.k === 'raise' || f.k === 'piece' || f.k === 'undo' || f.k === 'review' || f.k === 'report' || f.k === 'back') this.sendMade(p);
    switch (f.k) {
      case 'isle-earth': {
        const isle = Object.values(w.isles).find(i => i.id === f.id)?.isle;
        for (const p of this.people.values()) {
          if (p.me.place === f.id) p.isle = isle;
          // A rate-limited rename may still be waiting with a copy of the old bed.
          const later = p.isleLater.get(f.id);
          if (later) later.isle = { ...fields(later.isle), earth: isle?.earth };
          if (p.me.place === f.id || p.me.id === f.by) this.send(p.client, { t: 'isle-earth', id: f.id, patch: f.patch, at: f.at, by: f.by });
        }
        break;
      }
      case 'raise':
        for (const p of this.people.values()) {
          const rim = w.rim.map((l) => this.dressLog(l, p.me.id));
          for (let slot = 0; slot < SLOTS; slot++) p.saw.delete(`slot ${slot}`);
          for (const l of rim) p.saw.set(`slot ${l.slot}`, logStamp(l));
          this.send(p.client, { t: 'raise', band: this.dressBand(w.bands.at(-1)!, p.me.id), rim });
        }
        break;
      case 'report':
        // A log that is already up the tree has no slot to redraw, so it is simply taken off that person's band.
        if (w.bands.some((b) => b.logs.some((l) => l.id === f.id))) for (const p of this.people.values()) if (p.me.id === f.by || w.verdicts[f.id] === 'hidden') this.send(p.client, { t: 'gone', id: f.id });
        this.refresh(); this.offTheLake(f.id);
        break;
      case 'review': this.refresh(); this.offTheLake(f.id); break;
      case 'log': case 'piece': case 'undo': case 'back': this.refresh(); break;
      case 'ruling':
        if (f.ruling.target === 'piece') {
          this.refresh();
          for (const p of this.people.values()) this.sendMade(p);
          break;
        }
        // A ruling on a wish changes whether the words are visible.
      case 'wish': case 'wish-is': case 'wish-paw': {
        const wish = w.wishes.find((q) => q.id === (f.k === 'wish' ? f.wish.id : f.k === 'ruling' ? f.ruling.id : f.id));
        if (wish) for (const p of this.people.values()) this.send(p.client, { t: 'wish', wish: this.dressWish(wish, p.me.id) });
        break;
      }
      case 'isle-delete':
        for (const p of [...this.people.values()]) if (p.me.place === f.id || p.me.place === `own:${f.by}`) this.sendHome(p, 'The owner deleted this island. You are back in town.');
      // falls through: every owner receives their current list, including other tabs.
      case 'isle-put': case 'isle-restore': case 'isle': case 'link':
        if (f.k === 'isle-put') for (const p of [...this.people.values()]) if (p.me.place === f.id) {
          if (f.isle.door === 'me' && p.me.id !== f.by) { this.sendHome(p, 'The owner closed the door. You are back in town.'); continue; }
          if (p.isle) p.isle = f.isle;
          this.showPlaces(p);
        }
        for (const p of this.people.values()) this.send(p.client, { t: 'isles', isles: this.islesFor(p.me.id), own: ownIsles(w, p.me.id), removed: removedIsle(w, p.me.id, this.now()) }); break;
    }
  }
  /** Where the whole town is with the thing it is making, or nothing in a browser playing alone. */
  private togetherNow(): Extract<ToYou, { t: 'together' }> | null {
    const w = this.ledger.world, now = w.together, got = brought(w);
    return now && { t: 'together', theme: now.theme, because: now.because, have: got.length, makers: makersOf(got), finished: w.finished.length };
  }
  private toldTogether = '';
  private showTogether(f?: Fact): void {
    const now = this.togetherNow(), text = JSON.stringify(now), done = f?.k === 'together' ? f.finished : undefined;
    if (!now || (text === this.toldTogether && !done)) return;
    this.toldTogether = text;
    this.everyone(done ? { ...now, done: { theme: done.theme, makers: done.makers } } : now);
  }
  /** After a report or a look: show everybody the lake as it is now, and bring visitors home from an island that is no longer on it. */
  private offTheLake(id: string): void {
    const w = this.ledger.world, isle = Object.entries(w.isles).find(([, i]) => i.id === id);
    if (!isle && !Object.values(w.links).some((l) => l.id === id)) return;
    const owner = isle && (isle[1].by ?? isle[0]);
    for (const p of [...this.people.values()]) {
      if (offLake(w, id) && p.me.place === id && p.me.id !== owner) this.sendHome(p, 'That island is off the lake for now. You are back in town.');
      this.send(p.client, { t: 'isles', isles: this.islesFor(p.me.id), own: ownIsles(w, p.me.id), removed: removedIsle(w, p.me.id, this.now()) });
    }
  }
  private sendMade(p: Here): void {
    const entries = madeBy(this.ledger.world, p.me.id, spot => this.standing(spot, p.me.id)?.id ?? null);
    // The same rule as undo itself: the last thing you made, for ten minutes, unless it has gone up the tree.
    const last = entries.find(e => ['standing', 'waiting', 'rim', 'raised', 'replaced'].includes(e.state) && !e.where.startsWith('wishes') && e.id[0] !== 'w');
    if (last && last.state !== 'raised' && this.now() - last.at < RULES.undoMs) last.until = last.at + RULES.undoMs;
    const empty = SPOTS.filter(s => !this.standing(s.id, p.me.id)).map(s => s.id);
    this.send(p.client, { t: 'made', entries, empty });
  }
  private refresh(): void {
    const { rim, pieces } = this.ledger.world;
    for (const p of this.people.values()) {
      const show = (place: string, now: { id: string; stamp: string } | null, message: () => ToYou) => {
        const had = p.saw.get(place);
        if (had?.id === now?.id && had?.stamp === now?.stamp) return;
        if (had && had.id !== now?.id) this.send(p.client, { t: 'gone', id: had.id });
        if (now) { p.saw.set(place, now); this.send(p.client, message()); } else p.saw.delete(place);
      };
      for (let slot = 0; slot < SLOTS; slot++) {
        const raw = rim.find((l) => l.slot === slot), log = raw ? this.dressLog(raw, p.me.id) : null;
        show(`slot ${slot}`, log && logStamp(log), () => ({ t: 'rim', log: log! }));
      }
      for (const spot of Object.keys(pieces)) {
        const piece = this.standing(spot, p.me.id), thing = piece && this.dressThing(piece);
        show(spot, thing && { id: thing.id, stamp: thing.state }, () => (spot === PLONK ? { t: 'hat', hat: thing! } : { t: 'thing', thing: thing! }));
      }
    }
  }

  // ------------------------------------------------------------ for the agent door

  /** A companion arrives, changes or goes. Others hear it as a fresh `join` for someone they already know. */
  companion(person: string, companion: Companion | null): void {
    const p = this.person(person);
    if (!p || JSON.stringify(p.me.companion) === JSON.stringify(companion)) return;
    p.me.companion = companion;
    for (const o of this.people.values()) if (o !== p) this.send(o.client, { t: 'join', person: this.seenBy(p, o) });
  }
  /** Their page went to sleep. The beaver sits down where it is, lets go of any paw, and everybody can see that it naps. */
  nap(client: string): void {
    const homeOwner = this.people.get(client)?.me.id;
    if (homeOwner) this.ledger.homes.close(homeOwner, this.now());
    const p = this.people.get(client);
    if (!p) return;
    try { this.ledger.finishEarth(p.me.id); } catch (error) { console.error(error); }
    this.saveLater(p); this.releasePaw(p); this.gestures.leave(p.me.id); this.unplan(p.me.id); this.ledger.quests.leave(p.me.id, this.now()); this.nest.away(p.me.id);
    p.me.mode = 'sit'; p.me.naps = true; p.vy = 0; p.moved = true;
    for (const o of this.people.values()) if (o !== p) this.send(o.client, { t: 'join', person: this.seenBy(p, o) });
  }
  /** Something a companion says out loud to the whole room. */
  aloud(person: string, text: string): void { this.everyone({ t: 'said', by: person, text, from: 'companion' }); }
}

/** Facts that can move the thing the town is making. */
const COUNTS: ReadonlySet<Fact['k']> = new Set(['together', 'piece', 'ruling', 'review', 'back', 'undo', 'report']);
/** Taken off the lake, by two reports or by whoever looks after the town. Its maker still has it. */
export const offLake = (w: World, id: string): boolean => w.verdicts[id] === 'hidden';
/** An island or link that anybody may find on the lake, with who made it. */
export const onLake = (w: World): { id: string; name: string; by: string; at: number }[] => [...Object.entries(w.isles).filter(([, i]) => i.isle.door === 'open').map(([key, i]) => ({ id: i.id, name: i.isle.name, by: i.by ?? key, at: i.at })), ...Object.entries(w.links).map(([by, l]) => ({ id: l.id, name: l.repo, by, at: l.at }))];
const logStamp = (l: RimLog) => ({ id: l.id, stamp: l.plain ? 'plain' : '' });

function hueOf(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255) as [number, number, number], top = Math.max(r, g, b), span = top - Math.min(r, g, b);
  if (!span) return 0;
  const h = top === r ? ((g - b) / span) % 6 : top === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return Math.round(((h * 60) + 360) % 360);
}
export const ownIsles = (w: World, by: string): import('./protocol.ts').OwnIsle[] => Object.entries(w.isles).filter(([k, i]) => (i.by ?? k) === by).map(([key, i]) => {
  const repo = i.repo ?? (key === by ? w.links[by]?.repo : undefined);
  return { id: i.id, isle: i.isle, at: i.at, ...(repo ? { repo } : {}) };
});
export const removedIsle = (w: World, by: string, now: number): import('./protocol.ts').RemovedIsle | null => { const i = w.removed[by]; return i && now - i.deleted < MONTH ? i : null; };

/** The things in a file as it was sent, before anything too much is left out of it. */
const sentThings = (raw: unknown): { thing: Thing }[] => { const { things } = fields(raw); return (Array.isArray(things) ? things.slice(0, 200) : []).flatMap((q) => { const t = readThing(fields(q).thing); return t.ok ? [{ thing: t.thing }] : []; }); };
const bytesOf = (v: unknown): number => new TextEncoder().encode(JSON.stringify(v)).length;
const fitsIslands = (w: World, by: string, isle: Isle, replacing?: string): boolean => JSON.stringify([isle, ...ownIsles(w, by).filter((i) => i.id !== replacing).map((i) => i.isle), ...(w.removed[by] && w.removed[by]!.id !== replacing ? [w.removed[by]!.isle] : [])]).length <= 1_000_000;
