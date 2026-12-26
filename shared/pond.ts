// The Returning Pond. One law, used by the browser, the server and an agent's dry run.
//
// The rim is an exact ellipse with a stump at each focus. Any ripple that leaves one stump, touches the rim and
// arrives at the other has travelled exactly 2a, whatever path it took. So a slap at one end always closes under
// the other end 8 beats later, all at once.

export const BPM = 100;
/** Metres a ripple travels per beat. */
export const PACE = 2;
export const POND = { a: 8, b: Math.sqrt(8 * 8 - 7 * 7), f: 7, water: 0.7, rim: 1.1 } as const;
/** Beats from one stump to the other. */
export const CROSS = (2 * POND.a) / PACE;
export const GRAVITY = 12;
/** A returned slap counts if it lands within this many beats of the arrival. */
export const WINDOW = 0.5;
export const CLEAN = 0.25;
export const BIG_WET = 2.1;
const WEAKEST = 0.15;

export type Stump = 'A' | 'B';
export const other = (s: Stump): Stump => (s === 'A' ? 'B' : 'A');
/** The near stump A is south (+z), the far stump B is north, towards the tree. */
export const stumpAt = (s: Stump): [x: number, z: number] => [0, s === 'A' ? POND.f : -POND.f];

export const beatAt = (ms: number, zero: number): number => ((ms - zero) / 60000) * BPM;
export const msOf = (beats: number): number => (beats * 60000) / BPM;
export const inPond = (x: number, z: number, margin = 0): boolean => (x / (POND.b + margin)) ** 2 + (z / (POND.a + margin)) ** 2 < 1;

/** Fourteen places on the rim: seven pairs facing each other across the water. Slot 0-6 is the east side, 7-13 the west. */
export const SLOTS = 14;
export const facing = (slot: number): number => (slot + 7) % SLOTS;
/** Distance in metres from stump A. Always a whole number of beats. */
export const slotReach = (slot: number): number => 2 * ((slot % 7) + 1);
export function slotAt(slot: number): { x: number; z: number; yaw: number } {
  const z = ((POND.a - slotReach(slot)) * POND.a) / POND.f;
  const x = POND.b * Math.sqrt(Math.max(0, 1 - (z / POND.a) ** 2)) * (slot < 7 ? 1 : -1);
  return { x, z, yaw: Math.atan2(x / POND.b ** 2, z / POND.a ** 2) };
}
/** Beats after a stump wave leaves `from` until it rings this slot. */
export const slotBeat = (slot: number, from: Stump): number => (from === 'A' ? slotReach(slot) : 2 * POND.a - slotReach(slot)) / PACE;

export interface Wave {
  id: number;
  from: Stump;
  /** Beat it left. */
  at: number;
  /** Strength. 1 is a good first slap. */
  q: number;
  /** Returns in a row that built this wave. */
  rally: number;
  by: string[];
}
/** A slap somewhere in open water: a plain ring that rings each log once and dies. */
export interface Ripple { id: number; x: number; z: number; at: number; q: number; by: string }

/** Beats until a plain ripple rings a slot, or null if it dies first. */
export function rippleBeat(r: { x: number; z: number }, slot: number): number | null {
  const s = slotAt(slot), d = Math.hypot(s.x - r.x, s.z - r.z);
  return d < 15 ? Math.round((d / PACE) * 4) / 4 : null;
}

export interface Slap { by: string; stump: Stump; beat: number; hold: number; /** Metres from the stump's centre. */ off: number }
export interface Arrival {
  wave: Wave;
  stump: Stump;
  result: 'thrown' | 'returned' | 'big-wet';
  /** Height in metres for anyone standing on the stump. */
  height: number;
  /** What leaves this stump next, if anything. */
  next: Wave | null;
}

/** 0.6 on a gappy rim, 0.68 on a full one: every log people add makes everybody fly higher. */
export const keeps = (logs: number): number => 0.6 + 0.08 * Math.min(1, logs / SLOTS);
export const throwHeight = (q: number): number => 1 + 4.2 * Math.min(q, 2.4);
export const launchSpeed = (height: number): number => Math.sqrt(2 * GRAVITY * height);

export function slapStrength(hold: number, off: number, beatError: number): number {
  // Held too long, the beaver topples over backwards and slaps with its belly.
  if (hold > 2) return 0.4;
  const centre = 1 - 0.5 * Math.min(1, off / 0.6), charge = Math.min(1, hold / 0.9), time = 1 - Math.min(1, Math.abs(beatError) / 0.5);
  return centre * (0.55 + 0.3 * charge + 0.15 * time);
}

/** Holds the live waves. Feed it slaps and time; it says who flies. */
export class PondSim {
  waves: Wave[] = [];
  ripples: Ripple[] = [];
  private readonly slaps: Slap[] = [];
  private nextId = 1;
  private readonly rippleHits = new Set<string>();
  logs = 0;
  lastWet = -999;

  /** A slap on a stump. Returns the wave it starts, or null when it answers one that is about to land. */
  slap(s: Slap, firstEver = false): Wave | null {
    const due = this.waves.find((w) => other(w.from) === s.stump && Math.abs(w.at + CROSS - s.beat) <= 2);
    this.slaps.push(s);
    if (this.slaps.length > 24) this.slaps.shift();
    if (due) return null;
    const near = Math.round(s.beat * 4) / 4;
    const q = firstEver ? 1 : slapStrength(s.hold, s.off, s.beat - Math.round(s.beat));
    const wave: Wave = { id: this.nextId++, from: s.stump, at: near, q, rally: 0, by: [s.by] };
    this.waves.push(wave);
    if (this.waves.length > 4) this.waves.shift();
    return wave;
  }

  splash(by: string, x: number, z: number, beat: number, q: number): Ripple {
    const r: Ripple = { id: this.nextId++, x, z, at: Math.round(beat * 4) / 4, q, by };
    this.ripples.push(r);
    if (this.ripples.length > 12) this.ripples.shift();
    return r;
  }

  /** The very same expanding ring reaches each stump at distance / PACE. It never reflects as a focus wave. */
  rippleArrivals(beat: number): Arrival[] {
    const out: Arrival[] = [];
    const live = new Set(this.ripples.flatMap(r => [`${r.id}A`, `${r.id}B`]));
    for (const key of this.rippleHits) if (!live.has(key)) this.rippleHits.delete(key);
    for (const r of this.ripples) for (const stump of ['A', 'B'] as const) {
      if (r.q < 1) continue;
      const [x, z] = stumpAt(stump), d = Math.hypot(x - r.x, z - r.z), at = r.at + d / PACE, key = `${r.id}${stump}`;
      if (beat < at || beat - at > 0.8 || this.rippleHits.has(key)) continue;
      this.rippleHits.add(key);
      out.push({ stump, result: 'thrown', height: throwHeight(r.q / (1 + d * 0.2)), next: null, wave: { id: r.id, from: other(stump), at: at - CROSS, q: r.q, rally: 0, by: [r.by] } });
    }
    return out;
  }

  /** Resolve every wave that has landed. Call often; `grace` beats are kept open for late answers from far away. */
  step(beat: number, grace = 0.42): Arrival[] {
    const out: Arrival[] = [];
    this.ripples = this.ripples.filter((r) => beat - r.at < 9);
    for (const wave of [...this.waves]) {
      const lands = wave.at + CROSS;
      if (beat < lands + grace) continue;
      this.waves.splice(this.waves.indexOf(wave), 1);
      const stump = other(wave.from), kept = wave.q * keeps(this.logs);
      const answer = this.slaps.filter((s) => s.stump === stump && Math.abs(s.beat - lands) <= WINDOW).sort((p, q) => Math.abs(p.beat - lands) - Math.abs(q.beat - lands))[0];
      let result: Arrival['result'] = 'thrown', q = kept, rally = 0, by = wave.by;
      if (answer) {
        q = kept + slapStrength(answer.hold, answer.off, answer.beat - lands);
        rally = wave.rally + 1;
        by = [...wave.by.filter((b) => b !== answer.by), answer.by].slice(-4);
        result = 'returned';
      }
      // The wave that arrives at full height drenches everyone, then the pond holds its breath.
      if (!answer && wave.q >= BIG_WET && lands - this.lastWet > 150) { result = 'big-wet'; this.lastWet = lands; q = 0; }
      const next = q >= WEAKEST ? { id: this.nextId++, from: stump, at: lands, q, rally, by } : null;
      if (next) this.waves.push(next);
      out.push({ wave, stump, result, height: result === 'big-wet' ? 11.5 : throwHeight(wave.q), next });
    }
    return out;
  }
}
