// What your light has noticed you doing, and nothing more than that. It stays on this device, fades by itself,
// always says why, and any of it can be thrown away with one tap.
import { GIFT } from '../game/lines.ts';
import type { Bead } from '../ui/contract.ts';

export type Leaning = 'carving' | 'sound' | 'water' | 'how' | 'far' | 'company';
/** `label` finishes the sentence "I think you like". `color` is the charm on the light's house. */
export const LEANINGS: readonly { id: Leaning; label: string; color: string }[] = [
  { id: 'carving', label: 'chewing things into shape', color: '#efca8f' },
  { id: 'sound', label: 'how things sound', color: '#f2b632' },
  { id: 'water', label: 'being in the water', color: '#4cc3c9' },
  { id: 'how', label: 'how things work', color: '#dd7f3f' },
  { id: 'far', label: 'edges and high places', color: '#c3cbe8' },
  { id: 'company', label: 'doing it with somebody', color: '#e2554a' },
];
const IDS = LEANINGS.map((l) => l.id);
/** Things the light can offer you, and what choosing one says. See INTRO in nudges.ts. */
export const PICKS: Record<string, Leaning> = { cog: 'how', shell: 'water', feather: 'far', 'chewed twig': 'carving', bell: 'sound', 'red string': 'company', 'wide leaf': 'company', cup: 'sound', 'leaky boot': 'water' };

const NUMBER = ['no times', 'once', 'twice', 'three times', 'four times', 'five times', 'six times', 'seven times', 'eight times', 'nine times', 'ten times', 'eleven times', 'twelve times'];
const times = (n: number) => NUMBER[n] ?? 'more than twelve times';

interface Deed {
  leans: Partial<Record<Leaning, number>>;
  /** Seconds. Seen again sooner than this, it is still the same go, so what we say stays true however often the game reports it. */
  same: number;
  one: string;
  many: (n: string) => string;
  /** When it was the same thing again and again. */
  again?: (n: string) => string;
}
const DEEDS: Record<string, Deed> = {
  willow: { leans: { water: 0.3 }, same: 0.1, one: GIFT.willowOnce, many: GIFT.willowOften },
  chew: { leans: { carving: 1, sound: 0.25 }, same: 8, one: 'you stopped to chew a log', many: (n) => `you stopped to chew ${n}` },
  seat: { leans: { carving: 0.6, sound: 0.4 }, same: 1, one: 'you fitted a log in the rim', many: (n) => `you fitted logs in the rim ${n}` },
  ring: { leans: { sound: 1 }, same: 0.15, one: 'you rang a log to hear it', many: (n) => `you rang the logs ${n}`, again: (n) => `you rang the same log ${n}` },
  'ring-log': { leans: { sound: 1 }, same: 0.15, one: 'you knocked on a log to hear it', many: (n) => `you knocked on the logs ${n}`, again: (n) => `you rang the same log ${n}` },
  bell: { leans: { sound: 0.8 }, same: 1, one: 'the bell rang because of you', many: (n) => `the bell rang because of you ${n}` },
  slap: { leans: { water: 0.35, sound: 0.35 }, same: 0.25, one: 'you slapped your tail', many: (n) => `you slapped your tail ${n}` },
  rally: { leans: { company: 0.5, sound: 0.3, water: 0.3 }, same: 1, one: 'you sent the ring back', many: (n) => `you sent the ring back ${n}` },
  ride: { leans: { far: 0.4, water: 0.4 }, same: 10, one: 'you rode the flume', many: (n) => `you rode the flume ${n}` },
  climb: { leans: { far: 1 }, same: 6, one: 'you climbed up for a look', many: (n) => `you went climbing ${n}` },
  // Also said when the pond does the jumping for you, so the words have to fit both.
  jump: { leans: { far: 0.35 }, same: 0.6, one: 'you left the ground', many: (n) => `you left the ground ${n}` },
  dive: { leans: { far: 0.6, water: 0.6 }, same: 2, one: 'you dived in', many: (n) => `you dived in ${n}` },
  swim: { leans: { water: 1 }, same: 8, one: 'you ended up in the water', many: (n) => `you ended up in the water ${n}` },
  'look-close': { leans: { how: 0.8, carving: 0.15 }, same: 1.5, one: 'you leaned in to look at something', many: (n) => `you leaned in to look ${n}`, again: (n) => `you looked at the same thing ${n}` },
  how: { leans: { how: 1.3 }, same: 1, one: 'you asked how something works', many: (n) => `you asked how things work ${n}` },
  'near-person': { leans: { company: 0.8 }, same: 12, one: 'you went and stood by somebody', many: (n) => `you went over to somebody ${n}` },
  paw: { leans: { company: 1.2 }, same: 2, one: 'you held out a paw', many: (n) => `you held out a paw ${n}` },
  invite: { leans: { company: 1.3 }, same: 4, one: 'you asked a friend over', many: (n) => `you asked friends over ${n}` },
  carry: { leans: { company: 0.35, carving: 0.4 }, same: 8, one: 'you picked something up and carried it', many: (n) => `you carried things about ${n}` },
  compose: { leans: { how: 0.4, carving: 0.6 }, same: 3, one: 'you wrote an idea down', many: (n) => `you wrote ideas down ${n}` },
  sit: { leans: { water: 0.3, sound: 0.3 }, same: 10, one: 'you sat down for a bit', many: (n) => `you sat down ${n}` },
  sail: { leans: { far: 1, water: 0.3 }, same: 5, one: 'you sailed out on the lake', many: (n) => `you sailed out on the lake ${n}` },
  steward: { leans: { how: 0.7, company: 0.2 }, same: 6, one: 'you asked Bramble something', many: (n) => `you asked Bramble things ${n}` },
  nook: { leans: { water: 0.7, far: 0.3 }, same: 20, one: 'you found the seat behind the waterfall', many: (n) => `you went behind the waterfall ${n}` },
  dock: { leans: { far: 0.7 }, same: 8, one: 'you went to look at the boats', many: (n) => `you went to look at the boats ${n}` },
  'leave-town': { leans: { far: 1.2 }, same: 20, one: 'you went past the edge of town', many: (n) => `you went past the edge of town ${n}` },
};

/** Use the same vocabulary for a single visit as for the light's beads. */
export function deedWords(key: string, count: number, same = 0): string {
  const d = DEEDS[key]!;
  return d.again && same >= 3 ? d.again(times(same)) : count === 1 ? d.one : d.many(times(count));
}

/** Weight a leaning needs before it is worth saying out loud. */
const CLEAR = 1.6;
const FADE_DAYS = 12;
const zero = (): Record<Leaning, number> => ({ carving: 0, sound: 0, water: 0, how: 0, far: 0, company: 0 });
const count = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e6;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export class Taste {
  /** Only accepted, distinct goes reach the local morning notebook. */
  noticed?: (deed: string, which: string) => void;
  private weight = zero();
  /** How many goes of each deed. */
  private done = new Map<string, number>();
  /** The same, for one particular log, thing or object: `ring:log-3`. */
  private which = new Map<string, number>();
  private denied = new Set<Leaning>();
  private watching = true;
  private readonly last = new Map<string, number>();
  private readonly now: () => number;

  /** `saved` comes from save(). Anything unreadable in it is left out. `now` is in milliseconds. */
  constructor(saved?: string, now: () => number = Date.now) {
    this.now = now;
    if (!saved) return;
    let raw: Record<string, unknown>;
    try { raw = obj(JSON.parse(saved)); } catch { return; }
    if (raw.v !== 1) return;
    this.watching = raw.on !== false;
    const days = Math.max(0, (now() - (count(raw.at) || typeof raw.at === 'number' ? Number(raw.at) : now())) / 864e5), fade = 0.5 ** (days / FADE_DAYS);
    for (const id of IDS) { const w = obj(raw.weight)[id]; if (count(w)) this.weight[id] = w * fade; }
    for (const [k, n] of Object.entries(obj(raw.done))) if (count(n) && (Object.hasOwn(DEEDS, k) || k === 'pick')) this.done.set(k, Math.round(n));
    for (const [k, n] of Object.entries(obj(raw.which)).slice(0, 60)) if (count(n) && k.length < 80) this.which.set(k, Math.round(n));
    if (Array.isArray(raw.denied)) for (const id of raw.denied) if (IDS.includes(id)) this.denied.add(id);
  }

  /**
   * Tell it what just happened: 'slap', 'climb', 'swim'. Say which one after a colon, 'ring:log-3', and it can notice favourites.
   * One call per go is enough. Calling every frame while something lasts also works and counts as one go. `amount` is how much of a go it was, usually 1.
   */
  saw(what: string, amount = 1): void {
    if (!this.watching || !(amount > 0)) return;
    const cut = what.indexOf(':'), deed = cut < 0 ? what : what.slice(0, cut), it = cut < 0 ? '' : what.slice(cut + 1);
    if (deed === 'pick') { const leaning = Object.hasOwn(PICKS, it) ? PICKS[it] : undefined; if (leaning) { this.fade(); this.weight[leaning] += 2.2; this.bump(deed, it); } return; }
    if (!Object.hasOwn(DEEDS, deed)) return;
    const d = DEEDS[deed]!;
    const now = this.now(), gone = (now - (this.last.get(what) ?? -1e12)) / 1000, fresh = gone >= d.same;
    this.last.set(what, now);
    if (this.last.size > 200) this.last.delete(this.last.keys().next().value!);
    if (fresh) { this.fade(); this.bump(deed, it); }
    const k = Math.min(3, amount) * (fresh ? 1 : 0.4 * Math.max(0, gone / d.same));
    for (const [id, w] of Object.entries(d.leans) as [Leaning, number][]) this.weight[id] += w * k;
  }

  /** Newer things matter a little more than older ones. */
  private fade(): void { for (const id of IDS) this.weight[id] *= 0.985; }

  private bump(deed: string, it: string): void {
    this.noticed?.(deed, it);
    this.done.set(deed, (this.done.get(deed) ?? 0) + 1);
    if (!it) return;
    const key = `${deed}:${it.slice(0, 40)}`;
    this.which.set(key, (this.which.get(key) ?? 0) + 1);
    if (this.which.size > 60) this.which.delete([...this.which].reduce((a, b) => (b[1] < a[1] ? b : a))[0]);
  }

  /** The true thing you did that says the most about this leaning. */
  private why(id: Leaning): string | null {
    const picked = Object.keys(PICKS).find((k) => PICKS[k] === id && this.which.has(`pick:${k}`));
    let best = picked ? 2.2 : 0, said = picked ? `you picked the ${picked}` : null;
    for (const [name, n] of this.done) {
      const d = DEEDS[name], w = (d?.leans[id] ?? 0) * n;
      if (!d || w <= best) continue;
      best = w;
      const most = Math.max(0, ...[...this.which].filter(([k]) => k.startsWith(`${name}:`)).map(([, m]) => m));
      said = deedWords(name, n, most);
    }
    return said;
  }

  /** What it would say out loud right now, clearest first. */
  beads(): Bead[] {
    return this.ranked(CLEAR).flatMap((id) => {
      const why = this.why(id), w = this.weight[id];
      return why ? [{ id, label: LEANINGS.find((l) => l.id === id)!.label, why, strength: Math.round((w / (w + 4)) * 100) / 100 }] : [];
    });
  }
  private ranked(floor: number): Leaning[] { return IDS.filter((id) => !this.denied.has(id) && this.weight[id] >= floor).sort((a, b) => this.weight[b] - this.weight[a]); }

  /** For choosing suggestions: strongest first, faint ones included. Empty when stopped, or when it knows nothing yet. */
  leans(): Leaning[] { return this.watching ? this.ranked(0.5) : []; }
  /** False once you have said "not me" to it. Suggestions leave it alone too. */
  welcome(id: Leaning): boolean { return !this.denied.has(id); }

  /** "Not me" is final until forget(). It will not argue, and it will not guess that one again. */
  correct(id: string, _what: 'not-me'): void {
    if (!IDS.includes(id as Leaning)) return;
    this.denied.add(id as Leaning);
    this.weight[id as Leaning] = 0;
  }
  /** Everything it noticed, gone. It keeps watching unless you also stop it. */
  forget(): void { this.weight = zero(); this.done.clear(); this.which.clear(); this.last.clear(); this.denied.clear(); }
  /** Stop noticing. What it already has stays on show, so you can see it and throw it away. */
  stop(): void { this.watching = false; }
  start(): void { this.watching = true; }
  get on(): boolean { return this.watching; }

  save(): string {
    const round = (n: number) => Math.round(n * 1000) / 1000;
    return JSON.stringify({ v: 1, on: this.watching, at: this.now(), weight: Object.fromEntries(IDS.map((id) => [id, round(this.weight[id])])), done: Object.fromEntries(this.done), which: Object.fromEntries(this.which), denied: [...this.denied] });
  }
}
