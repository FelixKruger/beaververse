// Every sound in Nearly, made from sums and dice. There are no recordings.
//
// The first half draws sounds onto tapes: plain functions that know nothing about the browser, so a test can listen to
// them. The second half, `Sound`, plays the tapes, keeps the water and the night running, and mixes.
import { BufferAttribute, BufferGeometry } from 'three';
import type { Ears } from '../contract.ts';
import { VALLEY_BEDS, VALLEY_BOOK } from './valley-sound.ts';
import type { ValleyBed } from './valley-sound.ts';
import { clamp, lerp, rng, smoothstep } from '../engine/noise.ts';
import { tier } from '../engine/quality.ts';
import { carved } from '../engine/ready.ts';
import { finish, sliced } from '../engine/slices.ts';

import { SCALE } from '../../shared/log.ts';
import { CREEK, DAM, damPoint, FALLS, PLACES, TREE } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';

const TAU = Math.PI * 2;
/** Phones draw coarser tapes and shorter loops, which a phone speaker cannot tell apart from the real thing. */
let coarse = tier === 'low';
const tapeRate = () => (coarse ? 32000 : 48000);
const long = () => (coarse ? 0.6 : 1);
/** Beds are soft-edged noise. Half the rate is half the memory and nobody can hear the difference. */
const BED_RATE = 24000;
export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

// ---------------------------------------------------------------- tapes

/** Splits a sound into low, band and high. Steady enough to sweep. */
class Sieve {
  low = 0; band = 0; high = 0;
  private g = 0; private k = 1; private d = 1; private s1 = 0; private s2 = 0;
  tune(freq: number, q: number, rate: number): this {
    this.g = Math.tan(Math.PI * Math.min(0.45, freq / rate));
    this.k = 1 / q;
    this.d = 1 / (1 + this.g * (this.g + this.k));
    return this;
  }
  pass(x: number): void {
    const { g, k } = this;
    this.high = (x - (k + g) * this.s1 - this.s2) * this.d;
    const band = g * this.high + this.s1;
    this.s1 = g * this.high + band;
    this.low = g * band + this.s2;
    this.s2 = g * band + this.low;
    this.band = band * k;
  }
}

interface Band {
  freq: number; q: number; loud: number;
  /** How often, in Hz, and how much this band swells and sinks by itself. */
  flutter?: number; depth?: number;
  /** The same in both ears. Low bands want this. */
  mono?: boolean;
}

/** One moment of a voice: time, pitch, loudness, the two resonances that make a vowel, and breath. */
type Vowel = [t: number, midi: number, loud: number, f1: number, f2: number, breath: number];

/** A blank tape you can strike, blow across and drip onto. A loop wraps round, so its seam cannot be heard. */
export class Tape {
  readonly rate: number;
  readonly loop: boolean;
  readonly sides: Float32Array<ArrayBuffer>[];
  readonly roll: () => number;

  constructor(seconds: number, seed: number, { sides = 1, loop = false, rate = tapeRate() } = {}) {
    this.rate = rate;
    this.loop = loop;
    this.sides = Array.from({ length: sides }, () => new Float32Array(Math.ceil(seconds * rate)));
    this.roll = rng(seed);
  }

  get length(): number { return this.sides[0].length; }
  get seconds(): number { return this.length / this.rate; }
  between(a: number, b: number): number { return a + (b - a) * this.roll(); }
  /** A random moment, likelier early, thinning out like rain that is stopping. */
  soon(fade: number): number { return -Math.log(1 - 0.985 * this.roll()) * fade; }

  private ears(pan: number): [l: number, r: number] {
    const turn = ((pan + 1) * Math.PI) / 4;
    return this.sides[1] ? [Math.cos(turn) * Math.SQRT2, Math.sin(turn) * Math.SQRT2] : [1, 0];
  }

  /** Write `count` samples from `at` seconds, placed between the ears. */
  private lay(at: number, count: number, pan: number, next: (k: number) => number): void {
    const n = this.length, [left, right] = this.sides, [l, r] = this.ears(pan);
    let j = Math.max(0, Math.round(at * this.rate));
    for (let k = 0; k < count; k++, j++) {
      if (j >= n) { if (!this.loop) return; j -= n; }
      const v = next(k);
      left[j] += v * l;
      if (right) right[j] += v * r;
    }
  }

  /** A struck thing: one pure tone that starts at once and dies away over `fade`. */
  ring(at: number, freq: number, loud: number, fade: number, pan = 0, attack = 0.0006): void {
    if (freq > this.rate * 0.42) return;
    const n = this.length, [left, right] = this.sides, [l, r] = this.ears(pan);
    const die = Math.exp(-1 / (fade * this.rate)), w = (TAU * freq) / this.rate, c = Math.cos(w) * die, s = Math.sin(w) * die;
    const soften = Math.exp(-1 / (attack * this.rate));
    let re = loud, im = 0, shut = 1, j = Math.max(0, Math.round(at * this.rate));
    // Written out rather than passed to lay(), because the bell alone is eleven million of these.
    for (let k = Math.ceil(fade * 8 * this.rate); k > 0; k--, j++) {
      if (j >= n) { if (!this.loop) return; j -= n; }
      const v = im * (1 - shut), turned = re * c - im * s;
      shut *= soften;
      im = re * s + im * c;
      re = turned;
      left[j] += v * l;
      if (right) right[j] += v * r;
    }
  }

  /** A tone whose pitch moves. */
  slide(at: number, seconds: number, freq: (t: number) => number, loud: (t: number) => number, pan = 0): void {
    let turn = 0;
    this.lay(at, Math.ceil(seconds * this.rate), pan, (k) => {
      const t = k / this.rate, edge = clamp(Math.min(t / 0.0015, (seconds - t) / 0.004));
      turn += (TAU * freq(t)) / this.rate;
      return Math.sin(turn) * loud(t) * edge;
    });
  }

  /** A crack, tick or scrape: a very short burst of noise with a colour. */
  grain(at: number, freq: number, q: number, loud: number, fade: number, pan = 0, part: 'low' | 'band' | 'high' = 'band'): void {
    const sieve = new Sieve().tune(freq, q, this.rate), die = Math.exp(-1 / (fade * this.rate));
    let level = loud;
    this.lay(at, Math.ceil(fade * 8 * this.rate), pan, () => {
      sieve.pass(this.roll() * 2 - 1);
      level *= die;
      return sieve[part] * level;
    });
  }

  /** Something rushing past your ear. The pitch falls as it goes by. */
  gust(at: number, seconds: number, freq: number, loud: number, pan: number): void {
    const sieve = new Sieve(), count = Math.ceil(seconds * this.rate);
    this.lay(at, count, pan, (k) => {
      const u = k / count;
      if (k % 32 === 0) sieve.tune(freq * (1.3 - 0.7 * u), 1.1, this.rate);
      sieve.pass(this.roll() * 2 - 1);
      return sieve.band * loud * Math.sin(Math.PI * u ** 0.75) ** 2;
    });
  }

  /** Air trapped under water sings at a pitch set by its size, and climbs as it nears the surface. This is what wet sounds like. */
  bubble(at: number, radius: number, loud: number, rise: number, pan = 0): void {
    const die = 0.13 / radius + 0.0072 * radius ** -1.5, w = (TAU * 3) / radius / this.rate, climb = (w * rise * die) / this.rate;
    const n = this.length, [left, right] = this.sides, [l, r] = this.ears(pan), fall = Math.exp(-die / this.rate), cc = Math.cos(climb), cs = Math.sin(climb);
    // Two turning hands: one draws the tone, the other makes the first turn faster.
    let re = 1, im = 0, c = Math.cos(w) * fall, k = Math.sin(w) * fall, j = Math.max(0, Math.round(at * this.rate));
    for (let i = Math.ceil((6.5 / die) * this.rate); i > 0; i--, j++) {
      if (j >= n) { if (!this.loop) return; j -= n; }
      const v = im * loud, turned = re * c - im * k, quicker = c * cc - k * cs;
      im = re * k + im * c;
      re = turned;
      k = c * cs + k * cc;
      c = quicker;
      left[j] += v * l;
      if (right) right[j] += v * r;
    }
  }

  /** Many bubbles, mostly small. `when` picks a moment for each. */
  *bubbles(count: number, when: () => number, small: number, big: number, loud: number, spread = 0.8): Generator<void> {
    for (let i = 0; i < count; i++) {
      if (i % 24 === 23) yield;
      const radius = small * (big / small) ** (this.roll() ** 1.7);
      this.bubble(when(), radius, loud * (radius / big) ** 0.6 * this.between(0.25, 1), this.between(0, 0.09), this.between(-spread, spread));
    }
  }

  /** Moving water and air: bands of noise that each swell and sink on their own, or it would sound like a detuned radio. */
  *rush(bands: Band[], shape: (t: number, band: number) => number = () => 1): Generator<void> {
    const n = this.length, seam = this.loop ? Math.round(0.4 * this.rate) : 0, block = 32;
    for (const [which, b] of bands.entries()) {
      const beats = Math.max(3, Math.round(this.seconds * (b.flutter ?? 2)));
      for (const ears of b.mono ? [this.sides] : this.sides.map((side) => [side])) {
        const sieve = new Sieve().tune(b.freq, b.q, this.rate), sway = Array.from({ length: beats }, () => this.roll() * 2 - 1);
        const levelAt = (i: number) => {
          const p = ((i % n) / n) * beats, a = Math.floor(p);
          return b.loud * shape(i / this.rate, which) * (1 + (b.depth ?? 0.3) * lerp(sway[a % beats], sway[(a + 1) % beats], smoothstep(0, 1, p - a)));
        };
        let level = levelAt(0);
        for (let i = 0; i < n + seam; i += block) {
          if (i % 16384 === 0) yield;
          const step = (levelAt(i + block) - level) / block, end = Math.min(n + seam, i + block);
          for (let j = i; j < end; j++) {
            sieve.pass(this.roll() * 2 - 1);
            level += step;
            // The end of a loop is played over its own beginning.
            const v = sieve.band * level * (j < seam ? Math.sin((j / seam) * Math.PI * 0.5) : j >= n ? Math.cos(((j - n) / seam) * Math.PI * 0.5) : 1);
            for (const side of ears) side[j % n] += v;
          }
        }
      }
    }
  }

  /** A small throat. `wobble` is vibrato in semitones, `rasp` a growl. */
  say(at: number, keys: Vowel[], { wobble = 0, rasp = 0 } = {}): void {
    const seconds = keys[keys.length - 1][0], block = 48, top = 30;
    const now = new Float64Array(top + 1), next = new Float64Array(top + 1), hush1 = new Sieve(), hush2 = new Sieve();
    let turn = 0, drift = 0, key = 0, freq = 0, loud = 0, breath = 0, loudStep = 0, breathStep = 0;
    const near = (f: number, peak: number, width: number) => 1 / (1 + ((f - peak) / width) ** 2);
    this.lay(at, Math.ceil(seconds * this.rate), 0, (i) => {
      if (i % block === 0) {
        const t = i / this.rate;
        while (key < keys.length - 2 && t >= keys[key + 1][0]) key++;
        const a = keys[key], b = keys[key + 1], u = smoothstep(a[0], b[0], t), at = (n: 1 | 2 | 3 | 4 | 5) => lerp(a[n], b[n], u);
        drift = drift * 0.985 + (this.roll() - 0.5) * 0.13;
        freq = hz(at(1) + drift + wobble * Math.sin(TAU * 6.8 * t));
        loudStep = (at(2) - loud) / block;
        breathStep = (at(2) * at(5) - breath) / block;
        const f1 = at(3), f2 = at(4);
        hush1.tune(f1 * 1.4, 2, this.rate);
        hush2.tune(f2 * 1.3, 2.5, this.rate);
        let power = 1e-6;
        for (let h = 1; h <= top; h++) {
          now[h] = next[h];
          const f = h * freq;
          next[h] = f > 9500 ? 0 : (h ** -0.8 / (1 + (f / 4300) ** 3)) * (near(f, f1, 130) + 0.55 * near(f, f2, 220) + 0.24 * near(f, 3400, 420) + 0.018);
          power += next[h] ** 2;
        }
        for (let h = 1; h <= top; h++) { next[h] /= Math.sqrt(power); if (i === 0) now[h] = next[h]; }
      }
      const u = (i % block) / block;
      turn += (TAU * freq) / this.rate;
      loud += loudStep;
      breath += breathStep;
      // Every harmonic from one sine and one cosine.
      const twice = 2 * Math.cos(turn);
      let before = 0, wave = Math.sin(turn), sum = 0;
      for (let h = 1; h <= top; h++) {
        sum += wave * (now[h] + (next[h] - now[h]) * u);
        const after = twice * wave - before;
        before = wave;
        wave = after;
      }
      const air = this.roll() * 2 - 1;
      hush1.pass(air);
      hush2.pass(air);
      return Math.tanh(sum * 1.3 * (1 - rasp * (0.5 + 0.5 * Math.sin(turn / 2)))) * loud + (hush1.band + hush2.band) * breath * 0.9;
    });
  }

  /** Turn it up and down by hand. */
  shape(loud: (t: number) => number): this {
    for (const side of this.sides) for (let i = 0; i < side.length; i++) side[i] *= loud(i / this.rate);
    return this;
  }

  /** Lean on the tape: peaks round over, so the body can come up. Louder without being taller. */
  drive(amount: number): this {
    this.level(1);
    for (const side of this.sides) for (let i = 0; i < side.length; i++) side[i] = Math.tanh(side[i] * amount);
    return this;
  }

  /** Bring the loudest moment to `peak`, and let the last hundredth of a second close. */
  level(peak = 0.9): this {
    let top = 1e-9;
    for (const side of this.sides) for (const v of side) top = Math.max(top, Math.abs(v));
    const n = this.length, tail = 0.012 * this.rate;
    for (const side of this.sides) for (let i = 0; i < n; i++) side[i] *= (peak / top) * (this.loop ? 1 : Math.min(1, (n - 1 - i) / tail));
    return this;
  }
}

/** Drawing is slow work for a phone, so a tape is drawn in small steps and the game gets a turn between them. */
type Drawing = Generator<void, Tape>;


/** A chewed log. Thinning the middle pulls its second and third voices to two and three octaves up, which is why chords stay sweet. */
function strikeLog(t: Tape, at: number, midi: number, loud: number, pan = 0): void {
  const f = hz(midi), deep = clamp((59 - midi) / 21), fade = 0.35 * (220 / f) ** 0.58;
  t.ring(at, f, loud, fade, pan, 0.0016);
  t.ring(at, f * 1.0006, loud * 0.2, fade * 1.4, pan, 0.004);
  // A small speaker cannot play the lowest logs, so they lean on their octave and the ear fills in the rest.
  t.ring(at, f * 2.003, loud * (0.05 + 0.2 * deep), fade * 0.55, pan, 0.002);
  t.ring(at, f * t.between(3.94, 4.02), loud * (0.27 + 0.2 * deep), fade * (0.2 + 0.1 * deep), pan);
  t.ring(at, f * t.between(9.3, 10.1), loud * (0.12 + 0.1 * deep), fade * 0.065 + 0.004, pan, 0.0003);
  // The knock belongs to the tree, not to the note, so it is the same for every log.
  t.grain(at, 620, 0.9, loud * 0.5, 0.0055, pan);
  t.ring(at, 196 * t.between(0.96, 1.04), loud * 0.16, 0.019, pan);
  t.ring(at, 437 * t.between(0.95, 1.05), loud * 0.15, 0.013, pan);
  t.ring(at, 1130 * t.between(0.94, 1.06), loud * 0.07, 0.006, pan);
}

export function* logTape(midi: number): Drawing {
  const t = new Tape(clamp(2.7 * (220 / hz(midi)) ** 0.58, 0.95, 5), midi * 7919);
  strikeLog(t, 0, midi, 1);
  return t.level();
}

/** Old bronze whose partials happen to spell D major, so it can never sour the pond. Struck with a wooden head. */
function* bellTape(): Drawing {
  const t = new Tape(9.5, 303);
  const partials: [freq: number, loud: number, fade: number, beat: number][] = [
    [146.3, 0.44, 2.4, 0.21], [293.0, 0.2, 2, 0.33], [369.6, 0.6, 2.1, 0.42], [441.2, 0.46, 1.8, 0.55], [586.1, 0.26, 1.4, 0.7], [741.5, 0.6, 1.25, 0.62],
    [988, 0.22, 0.75, 1.1], [1117, 0.3, 0.65, 0.9], [1483, 0.24, 0.36, 1.6], [1968, 0.18, 0.25, 2.1], [2462, 0.13, 0.17, 2.6], [3015, 0.1, 0.12, 3], [3620, 0.08, 0.085, 4], [4390, 0.06, 0.06, 5],
  ];
  // Each partial is a pair that has drifted apart, which is the slow shimmer.
  for (const [f, loud, fade, beat] of partials) { t.ring(0, f - beat / 2, loud, fade); yield; t.ring(0, f + beat / 2, loud * 0.62, fade * 0.93, 0, 0.002); yield; }
  for (let i = 0; i < 16; i++) t.ring(0, t.between(1300, 7200), 0.07, t.between(0.012, 0.055));
  for (const [f, loud, fade] of [[238, 0.5, 0.02], [515, 0.4, 0.013], [980, 0.2, 0.007]]) t.ring(0, f, loud, fade);
  t.grain(0, 1500, 0.8, 0.4, 0.004);
  for (const side of t.sides) for (let i = 0; i < side.length; i++) side[i] *= smoothstep(9.5, 6, i / t.rate);
  return t.level();
}

/** Tail on water: three edges landing a hair apart, a body, a cavity that closes, and spray. */
function* slapWater(take: number): Drawing {
  const t = new Tape(1.1, 41 + take, { sides: 2 }), body = t.between(205, 240);
  t.grain(0, 1500, 0.6, 1.7, 0.004, 0, 'high');
  t.grain(0.006, 2300, 0.7, 1.4, 0.006, -0.35);
  t.grain(0.013, 1600, 0.7, 1.3, 0.009, 0.35);
  t.grain(0, 620, 0.7, 2.6, 0.034);
  t.slide(0, 0.45, (s) => 92 + (body - 92) * Math.exp(-s / 0.035), (s) => 0.62 * Math.exp(-s / 0.058));
  t.drive(2.1);
  t.bubble(t.between(0.05, 0.07), 0.0115, 0.36, 0.13);
  t.bubble(t.between(0.09, 0.13), 0.008, 0.28, 0.12, 0.3);
  t.grain(0.004, 3600, 0.5, 0.36, 0.13);
  yield* t.bubbles(80, () => 0.03 + t.soon(0.2), 0.0011, 0.0055, 0.18);
  return t.level();
}

function* slapWood(take: number): Drawing {
  const t = new Tape(0.75, 61 + take), size = t.between(0.93, 1.08);
  t.grain(0, 1900, 0.6, 1.8, 0.0032, 0, 'high');
  t.grain(0.004, 950, 0.8, 1.9, 0.009);
  for (const [f, loud, fade] of [[146.8, 0.42, 0.075], [231, 0.5, 0.055], [398, 0.62, 0.042], [676, 0.5, 0.026], [1108, 0.34, 0.015]]) {
    t.ring(0, f * size, loud, fade);
    // The plank jumps and lands again.
    t.ring(0.052, f * size * 1.02, loud * 0.2, fade * 0.7);
  }
  t.drive(1.7);
  yield* t.bubbles(9, () => 0.02 + 0.2 * t.roll(), 0.0012, 0.004, 0.08);
  return t.level();
}

function* slapGround(take: number): Drawing {
  const t = new Tape(0.55, 81 + take);
  t.grain(0, 900, 0.6, 2.4, 0.013, 0, 'low');
  t.grain(0, 2000, 0.6, 1.5, 0.005);
  t.grain(0.003, 430, 0.9, 2, 0.026);
  t.slide(0, 0.4, (s) => 84 + 130 * Math.exp(-s / 0.024), (s) => 0.6 * Math.exp(-s / 0.05));
  t.drive(1.7);
  for (let i = 0; i < 46; i++) t.grain(0.015 + t.soon(0.07), t.between(1800, 6500), 1.5, 0.2 * t.roll(), 0.0016);
  return t.level();
}

/** `size` from a hop (0.1) to a belly-flop off the ski-jump (1). */
function* splashTape(size: number, seed: number): Drawing {
  const t = new Tape(0.8 + 2.2 * size, seed, { sides: 2 });
  t.grain(0, 1300, 0.6, 1.6 * size + 0.2, 0.005 + 0.006 * size, 0, 'high');
  t.grain(0, 560, 0.6, 2.2 * size + 0.3, 0.022 + 0.045 * size);
  if (size > 0.3) t.slide(0, 0.8, (s) => 58 + 130 * Math.exp(-s / 0.045), (s) => 0.7 * size * Math.exp(-s / 0.1));
  // Up as a crown, down as rain.
  yield* t.rush([{ freq: 750, q: 0.6, loud: 0.95, flutter: 12, depth: 0.4 }, { freq: 2900, q: 0.5, loud: 0.75, flutter: 16, depth: 0.5 }], (s, band) =>
    (0.3 + 0.7 * size) * smoothstep(0, 0.03 + 0.06 * size, s) * Math.exp(-s / ((band ? 0.13 : 0.08) + (band ? 0.3 : 0.19) * size)));
  t.drive(1 + size);
  // The hole you made closes over you, and gulps.
  const big = 0.007 + 0.012 * size;
  t.bubble(0.07 + 0.09 * size, big, 0.55, 0.1);
  t.bubble(0.12 + 0.15 * size, big * 0.72, 0.4, 0.13, -0.3);
  t.bubble(0.16 + 0.24 * size, big * 0.6, 0.32, 0.13, 0.35);
  yield* t.bubbles(Math.round(50 + 210 * size), () => 0.04 + t.soon(0.14 + 0.42 * size), 0.0011, 0.004 + 0.004 * size, 0.2);
  if (size > 0.6) yield* t.bubbles(170, () => 0.45 + 0.42 * (t.roll() + t.roll() + t.roll()), 0.0011, 0.0045, 0.15);
  return t.level();
}

/** The ring lands: a hit you feel, then a column of water going up and coming back as rain. */
function* whompTape(): Drawing {
  const t = new Tape(3, 505, { sides: 2 });
  t.slide(0, 1.4, (s) => 41 + 100 * Math.exp(-s / 0.06), (s) => 0.95 * Math.exp(-s / 0.19));
  t.slide(0, 0.5, (s) => 88 + 240 * Math.exp(-s / 0.05), (s) => 0.7 * Math.exp(-s / 0.11));
  t.grain(0, 900, 0.6, 1.6, 0.01);
  t.grain(0.001, 330, 0.7, 2.6, 0.075);
  yield* t.rush([
    { freq: 260, q: 0.7, loud: 2.2, mono: true, flutter: 9 }, { freq: 760, q: 0.6, loud: 1.7, flutter: 11, depth: 0.45 },
    { freq: 2100, q: 0.6, loud: 1.05, flutter: 14, depth: 0.5 }, { freq: 5200, q: 0.5, loud: 0.5, flutter: 14, depth: 0.5 },
  ], (s, band) => smoothstep(0.004 + band * 0.012, 0.05 + band * 0.05, s) * Math.exp(-s / (0.15 + band * 0.1)));
  t.drive(2);
  yield* t.bubbles(110, () => 0.05 + t.soon(0.22), 0.002, 0.013, 0.3);
  yield* t.bubbles(260, () => 0.6 + 0.6 * (t.roll() + t.roll() + t.roll()), 0.0011, 0.005, 0.15);
  return t.level();
}

/** The lake, let loose. It has to break a silence, so it hits first and then keeps growing. */
function* roarTape(): Drawing {
  const t = new Tape(4, 11, { sides: 2 });
  yield* t.rush([
    { freq: 58, q: 1.2, loud: 1.7, mono: true, flutter: 5 }, { freq: 112, q: 1.1, loud: 1.7, mono: true, flutter: 8, depth: 0.45 },
    { freq: 235, q: 0.8, loud: 1.5, flutter: 9, depth: 0.45 }, { freq: 480, q: 0.7, loud: 1.45, flutter: 11, depth: 0.5 },
    { freq: 1150, q: 0.6, loud: 1.15, flutter: 14, depth: 0.5 }, { freq: 2700, q: 0.5, loud: 0.8, flutter: 17, depth: 0.5 }, { freq: 6200, q: 0.5, loud: 0.45, flutter: 17, depth: 0.5 },
  // Low water arrives first, spray last.
  ], (s, band) => Math.exp(-(((s - 0.05) / 0.07) ** 2)) + smoothstep(0, 0.12 + band * 0.045, s));
  yield* t.bubbles(360, () => 0.12 + 3 * t.roll() ** 1.3, 0.0025, 0.017, 0.8, 1);
  t.drive(3);
  yield;
  t.shape((s) => (0.74 + 0.26 * smoothstep(0.1, 0.85, s)) * Math.exp(-Math.max(0, s - 1) / 1.05) * smoothstep(3.98, 2.7, s));
  yield;
  // The log lets go like a cork, just ahead of the lake.
  t.slide(0, 0.2, (s) => 96 + 390 * Math.exp(-s / 0.017), (s) => 0.75 * Math.exp(-s / 0.045));
  for (const [f, loud, fade] of [[176, 0.36, 0.05], [402, 0.45, 0.03], [745, 0.36, 0.018], [1310, 0.28, 0.009]]) t.ring(0.002, f, loud, fade);
  t.grain(0, 2000, 0.6, 0.9, 0.005, 0, 'high');
  return t.level();
}

/** One bite of wood. Small fibres letting go, most of them at the start. */
function* crunchTape(take: number): Drawing {
  const t = new Tape(0.17, 121 + take);
  const cracks = 9 + Math.floor(t.roll() * 8);
  for (let i = 0; i < cracks; i++) {
    const at = 0.1 * t.roll() ** 1.6, loud = t.between(0.25, 1) * (1 - at * 5);
    t.grain(at, t.between(1100, 4200), 1.6, loud, t.between(0.0008, 0.0026));
    t.ring(at, t.between(480, 620), loud * 0.3, 0.007);
    t.ring(at, t.between(850, 1700), loud * 0.24, 0.0045);
  }
  t.grain(0, 300, 0.8, 0.8, 0.016);
  return t.level();
}

/** A log seated in the rim: heavy, then a squelch, then a tiny settling tick that says it fits. */
function* thunkTape(take: number): Drawing {
  const t = new Tape(0.95, 141 + take);
  t.slide(0, 0.5, (s) => 73.4 + 90 * Math.exp(-s / 0.022), (s) => 0.7 * Math.exp(-s / 0.09));
  for (const [f, loud, fade] of [[146.8, 0.7, 0.12], [220, 0.62, 0.085], [371, 0.6, 0.055], [589, 0.42, 0.034], [1040, 0.24, 0.016]]) t.ring(0, f * t.between(0.985, 1.015), loud, fade);
  t.grain(0, 900, 0.7, 2.2, 0.009, 0, 'low');
  t.drive(1.8);
  yield* t.bubbles(16, () => 0.045 + 0.2 * t.roll(), 0.002, 0.008, 0.18);
  t.ring(0.15, 740, 0.13, 0.016);
  t.ring(0.15, 1480, 0.08, 0.009);
  return t.level();
}

/** Timber under load sticks and slips. Each slip knocks the same few resonances, and the slips come faster as it gives. */
function* creakTape(take: number): Drawing {
  const t = new Tape(1.5, 161 + take), length = t.between(0.85, 1.25), slow = t.between(19, 26), fast = t.between(48, 72), bend = t.between(0.45, 0.75);
  const modes = [t.between(280, 330), t.between(520, 600), t.between(860, 960), t.between(1400, 1600), t.between(2200, 2500)];
  for (let at = 0.01; at < length;) {
    const u = at / length, pull = Math.sin(Math.PI * u) ** 0.7 * t.between(0.55, 1), pace = lerp(slow, fast, smoothstep(0, bend, u) * (1 - 0.6 * smoothstep(bend, 1, u)));
    modes.forEach((f, i) => t.ring(at, f * (1 + (0.1 * (pace - slow)) / fast), (pull * t.between(0.5, 1)) / (1 + i * 0.7), 0.011 / (1 + i * 0.35), 0, 0.0004));
    t.grain(at, 1700, 1.2, pull * 0.16, 0.0014);
    at += t.between(0.85, 1.15) / pace;
  }
  return t.level();
}

const STEPS: Record<'wood' | 'grass' | 'stone' | 'water', (t: Tape) => Generator<void> | void> = {
  // A soft pad first, then a claw.
  wood: (t) => {
    const size = t.between(0.9, 1.12);
    t.grain(0, 420, 0.8, 1, 0.009, 0, 'low');
    for (const [f, loud, fade] of [[186, 0.6, 0.028], [342, 0.5, 0.019], [610, 0.25, 0.011]]) t.ring(0, f * size, loud, fade);
    t.grain(0.021, 2600, 1.4, 0.16, 0.0016);
  },
  grass: (t) => {
    t.grain(0, 260, 0.7, 1.1, 0.012, 0, 'low');
    for (let i = 0; i < 26; i++) t.grain(0.09 * t.roll(), t.between(1900, 5200), 1.2, 0.42 * t.roll(), 0.0028);
  },
  stone: (t) => {
    t.grain(0, 900, 0.8, 1, 0.005, 0, 'low');
    t.ring(0, t.between(700, 780), 0.24, 0.007);
    t.grain(0.017, 3300, 2, 0.34, 0.0016);
    t.grain(0.026, 3900, 2, 0.2, 0.0012);
  },
  water: function* (t) {
    t.grain(0, 700, 0.7, 0.8, 0.013);
    t.bubble(0.02, t.between(0.006, 0.009), 0.6, 0.14);
    yield* t.bubbles(16, () => 0.01 + 0.2 * t.roll(), 0.0013, 0.0045, 0.32);
  },
};

const MOODS: Record<'effort' | 'yelp' | 'happy' | 'huh' | 'sneeze' | 'hello', (t: Tape, k: number) => Generator<void> | void> = {
  // Straining at a log, then letting the breath go.
  effort: (t, k) => t.say(0, [[0, 55, 0, 330, 1150, 0], [0.05, 56, 0.6, 330, 1150, 0.05], [0.3, 59 + k, 0.85, 370, 1250, 0.05], [0.46, 60.5 + k, 1, 560, 1150, 0.1], [0.54, 56, 0.75, 760, 1300, 0.45], [0.82, 49, 0, 700, 1200, 1.2]], { rasp: 0.45 }),
  // Thrown by a pond and rather enjoying it.
  yelp: (t, k) => t.say(0, [[0, 58, 0, 380, 780, 0.1], [0.05, 61, 0.8, 620, 1050, 0.05], [0.15, 71 + k, 1, 820, 1450, 0.03], [0.3, 74 + k, 0.95, 560, 1050, 0.03], [0.62, 70 + k, 0.7, 420, 880, 0.06], [0.95, 61, 0, 360, 800, 0.3]], { wobble: 0.75 }),
  // A chuckle in the cheeks, ending with two teeth meeting.
  happy: (t, k) => {
    [62, 64, 62, 59].slice(0, 3 + (k % 2)).forEach((note, i) => {
      const at = i * 0.128;
      t.say(at, [[0, note + 1 + k, 0, 620, 1650, 1], [0.022, note + 1.5 + k, 0.5, 640, 1700, 0.8], [0.05, note + k, 1 - i * 0.14, 660, 1750, 0.08], [0.115, note - 2 + k, 0, 520, 1500, 0.25]], { rasp: 0.2 });
    });
    t.grain(0.6, 2500, 2.5, 0.35, 0.002);
    t.ring(0.6, 1240, 0.22, 0.006);
  },
  huh: (t, k) => t.say(0, [[0, 57, 0, 340, 1000, 0.05], [0.04, 57, 0.8, 380, 1150, 0.03], [0.15, 58, 0.85, 460, 1250, 0.03], [0.29, 65 + k, 0.7, 400, 1500, 0.05], [0.37, 67 + k, 0, 340, 1500, 0.1]]),
  // Ah. Aah. Then everything at once.
  sneeze: function* (t, k) {
    t.say(0, [[0, 59, 0, 620, 1300, 1], [0.05, 60, 0.35, 700, 1350, 0.9], [0.19, 63 + k, 0, 720, 1450, 1]]);
    t.say(0.32, [[0, 62, 0, 660, 1350, 1], [0.05, 63, 0.5, 740, 1400, 0.8], [0.26, 68 + k, 0, 760, 1600, 1]]);
    t.grain(0.72, 3900, 0.8, 1.7, 0.035);
    t.grain(0.725, 1500, 0.7, 1.1, 0.028);
    t.say(0.735, [[0, 69, 0.6, 420, 1500, 1], [0.05, 64, 0.95, 380, 1150, 0.6], [0.17, 57, 0.5, 340, 850, 0.3], [0.36, 50, 0, 320, 800, 0.5]], { rasp: 0.55 });
    yield* t.bubbles(14, () => 0.78 + 0.25 * t.roll(), 0.0012, 0.004, 0.16);
  },
  // Up a fourth, like a door being held open.
  hello: (t, k) => t.say(0, [[0, 57, 0, 330, 900, 0.05], [0.05, 57, 0.75, 360, 950, 0.03], [0.17, 57, 0.7, 430, 900, 0.03], [0.24, 62.6 + 2 * k, 1, 660, 1050, 0.05], [0.33, 63.4 + 2 * k, 0.95, 640, 1250, 0.03], [0.47, 61.8 + 2 * k, 0.8, 480, 900, 0.05], [0.66, 58, 0, 380, 800, 0.25]], { wobble: 0.12, rasp: 0.12 }),
};

/** A bead of glass that chirps: each note leaps up to its pitch, then hangs in the air. */
function glass(t: Tape, at: number, midi: number, loud: number, fade: number, scoop = 0.14): void {
  const f = hz(midi), wide = (t.roll() - 0.5) * 0.7;
  t.slide(at, 0.05, (s) => f * (1 - scoop * Math.exp(-s / 0.009)), (s) => loud * 0.7 * Math.exp(-s / 0.014), wide);
  t.ring(at + 0.006, f, loud, fade, wide, 0.003);
  t.ring(at + 0.006, f * 1.003, loud * 0.4, fade * 1.2, -wide, 0.004);
  t.ring(at + 0.006, f * 2.76, loud * 0.3, fade * 0.5, wide, 0.001);
  t.ring(at + 0.006, f * 5.4, loud * 0.14, fade * 0.2, -wide, 0.0005);
}
const CHIRPS: Record<'chirp' | 'think' | 'glad' | 'hello' | 'bye', [at: number, midi: number, loud: number, fade: number][][]> = {
  chirp: [[[0, 88, 0.8, 0.07], [0.075, 93, 1, 0.13]], [[0, 93, 0.9, 0.06], [0.06, 90, 0.7, 0.06], [0.13, 95, 1, 0.12]], [[0, 90, 1, 0.13]]],
  think: [[[0, 86, 0.6, 0.22], [0.21, 90, 0.5, 0.22], [0.4, 88, 0.55, 0.22], [0.66, 93, 0.45, 0.34]], [[0, 90, 0.6, 0.22], [0.24, 86, 0.5, 0.22], [0.42, 93, 0.5, 0.36]]],
  glad: [[[0, 86, 0.7, 0.09], [0.07, 90, 0.8, 0.09], [0.14, 93, 0.9, 0.1], [0.21, 98, 1, 0.3]], [[0, 90, 0.8, 0.08], [0.07, 93, 0.9, 0.08], [0.17, 93, 0.8, 0.07], [0.24, 98, 1, 0.3]]],
  hello: [[[0, 86, 0.9, 0.12], [0.13, 93, 1, 0.3]]],
  bye: [[[0, 93, 1, 0.14], [0.15, 88, 0.8, 0.16], [0.33, 86, 0.65, 0.42]]],
};

/** One. Dry. Rip. */
function* frogTape(): Drawing {
  const t = new Tape(0.42, 707);
  let at = 0;
  for (let i = 0; i < 21; i++) {
    const u = i / 20, loud = (0.25 + 0.75 * smoothstep(0, 0.35, u)) * (1 - 0.35 * smoothstep(0.85, 1, u));
    for (const [f, part, fade] of [[lerp(610, 760, u), 0.7, 0.0055], [lerp(1180, 1560, u), 1, 0.0042], [2700, 0.3, 0.002]]) t.ring(at, f, loud * part, fade, 0, 0.0003);
    t.ring(at, 205, loud * 0.3, 0.006);
    at += 1 / lerp(62, 104, u ** 1.6);
  }
  return t.level();
}

const TAPS: Record<'tap' | 'open' | 'close' | 'yes', [at: number, midi: number, loud: number][]> = {
  tap: [[0, 86, 1]],
  open: [[0, 74, 0.8], [0.06, 81, 1]],
  close: [[0, 81, 0.9], [0.06, 74, 0.8]],
  yes: [[0, 62, 0.7], [0.075, 69, 0.8], [0.15, 74, 1], [0.15, 78, 0.55]],
};
function* tapTape(kind: keyof typeof TAPS): Drawing {
  const t = new Tape(kind === 'yes' ? 1.6 : 0.95, 811);
  for (const [at, midi, loud] of TAPS[kind]) strikeLog(t, at, midi, loud);
  return t.level();
}

function* ghostTape(): Drawing {
  const t = new Tape(1.3, 821, { sides: 2 });
  [[0, 86, -0.4], [0.09, 93, 0.4]].forEach(([at, midi, pan]) => {
    t.ring(at, hz(midi), 0.7, 0.2, pan, 0.03);
    t.ring(at, hz(midi) * 1.004, 0.5, 0.22, -pan, 0.04);
  });
  yield* t.rush([{ freq: 5200, q: 2, loud: 0.12 }], (s) => smoothstep(0, 0.08, s) * Math.exp(-s / 0.13));
  return t.level();
}

/** The whole crown shivering once. */
function* leavesTape(): Drawing {
  const t = new Tape(5, 931, { sides: 2 });
  yield* t.rush([{ freq: 2600, q: 0.7, loud: 0.8, flutter: 8, depth: 0.75 }, { freq: 4700, q: 0.8, loud: 0.7, flutter: 11, depth: 0.85 }, { freq: 420, q: 0.7, loud: 0.5, flutter: 2 }],
    (s) => smoothstep(0, 1.7, s) * smoothstep(4.95, 1.9, s));
  return t.level();
}

/** Two short, then two long, from somewhere up in the crown. */
function* owlTape(): Drawing {
  const t = new Tape(3.4, 901);
  for (const [at, long, midi, loud] of [[0, 0.3, 64, 0.8], [0.62, 0.17, 64, 0.5], [0.86, 0.2, 64, 0.6], [1.3, 0.55, 64, 1], [2.25, 0.75, 62, 0.75]]) {
    const f = hz(midi), swell = (s: number) => loud * Math.sin(Math.PI * clamp(s / long)) ** 0.6, pitch = (s: number) => f * (0.93 + 0.08 * Math.sin(Math.PI * clamp(s / long) ** 0.7));
    t.slide(at, long, pitch, swell);
    t.slide(at, long, (s) => 2 * pitch(s), (s) => 0.1 * swell(s));
    t.slide(at, long, (s) => 3 * pitch(s), (s) => 0.05 * swell(s));
  }
  return t.level();
}

/** The air of the town: a few hard logs nearby, a short soft tail, and one late answer off the face of the dam. */
export function* spaceTape(rate = 48000): Drawing {
  const t = new Tape(tier === 'low' ? 0.8 : 1.5, 23, { sides: 2, rate });
  for (const ms of [7, 11, 17, 23, 31, 42, 57, 76]) t.grain(ms / 1000, 1500, 0.5, (t.roll() < 0.5 ? -1 : 1) * 2.4 * Math.exp(-ms / 45), 0.0011, t.between(-0.9, 0.9));
  yield* t.rush([{ freq: 380, q: 0.6, loud: 0.5, depth: 0.2, flutter: 9 }, { freq: 1200, q: 0.5, loud: 0.42, depth: 0.2, flutter: 9 }, { freq: 3800, q: 0.5, loud: 0.26, depth: 0.2, flutter: 9 }],
    (s, band) => smoothstep(0.004, 0.03, s) * Math.exp(-s / [0.27, 0.2, 0.09][band]));
  for (const f of [238, 411, 655, 983]) t.ring(0.004, f, 0.05, 0.07, t.between(-0.5, 0.5));
  t.grain(0.214, 1000, 0.5, 1.5, 0.018, -0.45);
  t.grain(0.232, 900, 0.5, 1.2, 0.022, 0.5);
  return t.level(1);
}

// Beds. Each is a loop long enough that its return goes unnoticed.
const bed = (seconds: number, seed: number) => new Tape(seconds * long(), seed, { sides: 2, loop: true, rate: BED_RATE });

function* riverTape(): Drawing {
  const t = bed(11, 31), any = () => t.roll() * t.seconds;
  yield* t.rush([
    { freq: 170, q: 0.8, loud: 0.3, mono: true, flutter: 1.5 }, { freq: 420, q: 0.8, loud: 0.26, flutter: 3, depth: 0.45 },
    { freq: 1100, q: 0.6, loud: 0.13, flutter: 5, depth: 0.5 }, { freq: 3600, q: 0.5, loud: 0.05, flutter: 6, depth: 0.5 },
  ]);
  yield* t.bubbles(Math.round(105 * t.seconds), any, 0.0014, 0.0062, 0.4);
  // Babble comes in gulps, not evenly.
  for (let i = 0; i < 3 * t.seconds; i++) { const at = any(); yield* t.bubbles(5, () => at + 0.22 * t.roll(), 0.004, 0.0105, 0.46); }
  return t.level();
}

function* fallsTape(): Drawing {
  const t = bed(9, 37);
  yield* t.rush([
    { freq: 75, q: 1, loud: 1.1, mono: true, flutter: 3 }, { freq: 210, q: 0.8, loud: 0.95, flutter: 5, depth: 0.35 }, { freq: 560, q: 0.7, loud: 0.8, flutter: 8, depth: 0.35 },
    { freq: 1500, q: 0.6, loud: 0.4, flutter: 11, depth: 0.4 }, { freq: 4200, q: 0.5, loud: 0.22, flutter: 13, depth: 0.4 },
    // Sheets of it, falling a little unevenly.
    { freq: 820, q: 0.8, loud: 0.42, flutter: 0.8, depth: 0.75 }, { freq: 2700, q: 0.7, loud: 0.24, flutter: 1.1, depth: 0.8 },
  ]);
  yield* t.bubbles(Math.round(130 * t.seconds), () => t.roll() * t.seconds, 0.0016, 0.009, 0.34);
  return t.level();
}

function* nightTape(): Drawing {
  const t = bed(13, 43);
  for (const [f, pan, loud, every, pulses] of [[4080, -0.75, 1, 0.83, 4], [4390, 0.6, 0.75, 1.07, 3], [3820, 0.1, 0.4, 0.69, 5], [4710, 0.9, 0.42, 1.31, 3], [4230, -0.3, 0.3, 0.94, 4]]) {
    const count = Math.max(1, Math.round(t.seconds / every));
    for (let i = 0; i < count; i++) {
      // Now and then one of them listens instead.
      if (t.roll() < 0.16) continue;
      const at = ((i + t.between(-0.07, 0.07) + 1) / count) * t.seconds % t.seconds;
      for (let p = 0; p < pulses; p++) t.slide(at + p * 0.034, 0.021, (s) => f * (1 - 1.2 * s), (s) => 0.3 * loud * (0.6 + 0.4 * (p / pulses)) * Math.sin((Math.PI * s) / 0.021), pan);
    }
  }
  yield* t.rush([{ freq: 2500, q: 9, loud: 0.11, flutter: 21, depth: 0.95 }, { freq: 5600, q: 5, loud: 0.035, flutter: 1, depth: 0.7 }]);
  return t.level();
}

function* windTape(): Drawing {
  const t = bed(14, 47), once = TAU / t.seconds;
  const gust = (s: number) => 0.5 + 0.27 * Math.sin(once * s) + 0.18 * Math.sin(3 * once * s + 1.1) + 0.1 * Math.sin(5 * once * s + 2.6);
  yield* t.rush([
    { freq: 150, q: 0.8, loud: 0.8, mono: true, flutter: 0.7, depth: 0.4 }, { freq: 340, q: 1.1, loud: 0.62, flutter: 0.9, depth: 0.5 }, { freq: 720, q: 2.6, loud: 0.26, flutter: 0.6, depth: 0.75 },
    { freq: 3300, q: 0.7, loud: 0.17, flutter: 7, depth: 0.7 }, { freq: 6400, q: 0.7, loud: 0.09, flutter: 9, depth: 0.8 },
  // Leaves only speak once the gust is up.
  ], (s, band) => (band < 3 ? 0.3 + 0.9 * gust(s) : gust(s - 0.35) ** 2 * 1.9));
  return t.level();
}

function* rideTape(): Drawing {
  const t = bed(8, 53), joints = Math.round(t.seconds / 0.178), posts = Math.round(t.seconds / 1.1);
  yield* t.rush([
    { freq: 88, q: 1, loud: 1.2, mono: true, flutter: 7, depth: 0.4 }, { freq: 320, q: 1.6, loud: 0.85, mono: true, flutter: 6, depth: 0.55 }, { freq: 900, q: 0.7, loud: 0.5, flutter: 4, depth: 0.6 },
    { freq: 2600, q: 0.6, loud: 0.36, flutter: 9, depth: 0.6 }, { freq: 6000, q: 0.5, loud: 0.22, flutter: 11, depth: 0.6 },
  ]);
  yield* t.bubbles(Math.round(60 * t.seconds), () => t.roll() * t.seconds, 0.002, 0.012, 0.45);
  // The posts that hold the flume go by on either side.
  for (let i = 0; i < posts; i++) t.gust(((i + t.between(0, 0.35)) / posts) * t.seconds, t.between(0.26, 0.4), t.between(900, 1500), t.between(1, 1.9), i % 2 ? 0.85 : -0.85);
  // The log runs over the joints between boards, and no two boards are the same: tuk-tok, tuk-tak.
  for (let i = 0; i < joints; i++) {
    const at = ((i + t.between(0, 0.16)) / joints) * t.seconds, loud = t.between(0.12, 0.7) * (i % 2 ? 0.7 : 1), board = [0.8, 0.92, 1.08, 1.27][Math.floor(t.roll() * 4)];
    for (const [f, part, fade] of [[168, 1, 0.026], [331, 0.85, 0.019], [548, 0.6, 0.012], [890, 0.35, 0.007]]) t.ring(at, f * board * t.between(0.97, 1.03), loud * part, fade);
    t.grain(at, 1300, 1, loud * 0.7, 0.003);
  }
  return t.level();
}

/** Inside the tree with a lake leaning on the door: a held boom, and drips that answer themselves. */
function* tunnelTape(): Drawing {
  const t = bed(10, 59);
  yield* t.rush([
    { freq: 56, q: 5, loud: 2.6, mono: true, flutter: 0.8, depth: 0.5 }, { freq: 93, q: 6, loud: 1.7, mono: true, flutter: 1.1, depth: 0.55 }, { freq: 148, q: 6, loud: 0.95, flutter: 1.3, depth: 0.55 },
    { freq: 390, q: 1.5, loud: 0.16, flutter: 2, depth: 0.5 }, { freq: 1900, q: 0.8, loud: 0.02, flutter: 2 },
  ]);
  for (let i = 0; i < t.seconds * 0.8; i++) {
    const at = t.roll() * t.seconds, radius = t.between(0.0024, 0.0052), pan = t.between(-0.9, 0.9), loud = t.between(0.12, 0.32);
    for (let echo = 0; echo < 5; echo++) t.bubble(at + echo * 0.087 + echo * echo * 0.004, radius, loud * 0.48 ** echo, 0.1, pan * (echo % 2 ? -1 : 1));
  }
  return t.level();
}

/** Under water: your own blood, and slow bubbles past your ears. */
function* underTape(): Drawing {
  const t = bed(9, 61);
  yield* t.rush([{ freq: 62, q: 1.6, loud: 1.5, mono: true, flutter: 1.2, depth: 0.45 }, { freq: 190, q: 1.4, loud: 0.8, flutter: 1.6, depth: 0.5 }, { freq: 420, q: 1.2, loud: 0.22, flutter: 2.5, depth: 0.6 }]);
  for (let i = 0; i < t.seconds * 1.6; i++) { const at = t.roll() * t.seconds, pan = t.between(-0.8, 0.8); for (let k = 0; k < 4; k++) t.bubble(at + k * t.between(0.05, 0.09), t.between(0.006, 0.015), 0.42, 0.16, pan); }
  return t.level();
}

interface Recipe { takes: number; draw(take: number): Drawing }
const once = (draw: () => Drawing): Recipe => ({ takes: 1, draw });
const foley = (seconds: number, seed: number, takes: number, play: (t: Tape, take: number) => Generator<void> | void, sides = 1): Recipe =>
  ({ takes, draw: function* (take) { const t = new Tape(seconds, seed + take * 13, { sides }); yield* play(t, take) ?? []; return t.level(); } });

/** Every tape, in the order they are needed: the first thing anyone hears is the roar. */
export const BOOK: Record<string, Recipe> = {
  roar: once(roarTape), space: once(() => spaceTape()), tunnel: once(tunnelTape), ride: once(rideTape), falls: once(fallsTape),
  'splash big': once(() => splashTape(1, 71)), whomp: once(whompTape), bell: once(bellTape),
  ...Object.fromEntries(SCALE.map((midi) => [`log ${midi}`, once(() => logTape(midi))])),
  'voice yelp': foley(1.05, 211, 3, MOODS.yelp),
  river: once(riverTape), night: once(nightTape), wind: once(windTape), under: once(underTape),
  'slap water': { takes: 3, draw: slapWater }, 'slap wood': { takes: 3, draw: slapWood }, 'slap ground': { takes: 3, draw: slapGround },
  'splash small': { takes: 2, draw: (take) => splashTape(0.1, 74 + take) }, 'splash middle': { takes: 2, draw: (take) => splashTape(0.5, 77 + take) },
  'step wood': foley(0.14, 301, 4, STEPS.wood), 'step grass': foley(0.16, 311, 4, STEPS.grass), 'step stone': foley(0.1, 321, 4, STEPS.stone), 'step water': foley(0.34, 331, 4, STEPS.water),
  'voice hello': foley(0.7, 221, 2, MOODS.hello), 'voice happy': foley(0.72, 231, 3, MOODS.happy), 'voice effort': foley(0.9, 241, 3, MOODS.effort), 'voice huh': foley(0.42, 251, 3, MOODS.huh), 'voice sneeze': foley(1.25, 261, 2, MOODS.sneeze),
  thunk: { takes: 2, draw: thunkTape }, creak: { takes: 4, draw: creakTape }, crunch: { takes: 8, draw: crunchTape }, frog: once(frogTape), owl: once(owlTape), leaves: once(leavesTape),
  ...Object.fromEntries(Object.entries(CHIRPS).map(([mood, tunes]) => [`companion ${mood}`, foley(1.6, 401, tunes.length, (t, take) => { for (const [at, midi, loud, fade] of tunes[take]) glass(t, at, midi, loud, fade); }, 2)])),
  ...Object.fromEntries((['tap', 'open', 'close', 'yes'] as const).map((kind) => [`ui ${kind}`, once(() => tapTape(kind))])),
  'ui ghost': once(ghostTape),
  // Out of town. These are only drawn once somebody goes there.
  ...VALLEY_BOOK,
};

/** White noise to be shaped live. */
BOOK.hiss = once(function* () { const t = new Tape(2.7, 5, { loop: true }); for (let i = 0; i < t.length; i++) t.sides[0][i] = t.roll() * 1.8 - 0.9; return t; });

/** Draw one tape from start to finish. */
export const make = (name: string, take = 0): Tape => finish(BOOK[name].draw(take));

// ---------------------------------------------------------------- shapes in time

/** How much of a sound still reaches you from `d` metres: nearly all at five, a quarter at twenty. */
export const reach = (d: number): number => Math.min(1, 1.35 / (1 + (d / 9) ** 1.45));

/** The ring closing on a stump. A hiss and a tone climb, beating faster as the circle shrinks, and are loudest at the very last instant. */
export function closingShape(seconds: number): Record<'loud' | 'colour' | 'tone' | 'wide', Float32Array<ArrayBuffer>> {
  const n = Math.max(8, Math.ceil(seconds * 240)), make = (f: (u: number, i: number) => number) => Float32Array.from({ length: n }, (_, i) => f(i / (n - 1), i));
  let turn = 0;
  const beat = make((u) => (turn += (TAU * (3 + 20 * u * u) * seconds) / n)), last = beat[n - 1];
  return {
    loud: make((u, i) => smoothstep(0, 0.06, u) * (0.05 + 0.95 * u ** 2.3) * (1 - (0.55 - 0.3 * u) * (0.5 - 0.5 * Math.cos(beat[i] - last)))),
    colour: make((u) => 420 * (6800 / 420) ** (u ** 1.15)),
    tone: make((u) => hz(50) * 8 ** (u ** 1.3)),
    wide: make((u) => 1 - u ** 1.5),
  };
}

export interface Note { midi: number; at: number; long: number }
/** The tune this town hums when it thinks nobody is listening. */
const CALL = [62, 66, 69, 71, 69];
/** A few notes of the call, sometimes moved, never hurried. */
export function phrase(roll: () => number): Note[] {
  const from = Math.floor(roll() * 2), count = 3 + Math.floor(roll() * (CALL.length - from - 2)), move = Math.floor(roll() * 4) - 2;
  let at = 0;
  return CALL.slice(from, from + count).map((midi, i) => {
    const long = (i === count - 1 ? 2.4 : 1.05) * (0.85 + 0.4 * roll()), note = { midi: SCALE[SCALE.indexOf(midi as (typeof SCALE)[number]) + move], at, long };
    at += long;
    return note;
  });
}
/** What travels to the far stump comes home in reverse, and so does a tune. */
export function answer(notes: Note[]): Note[] {
  let at = 0;
  return notes.map((n) => n.midi).reverse().map((midi, i) => { const note = { midi, at, long: notes[i].long }; at += note.long; return note; });
}

// ---------------------------------------------------------------- the mixer

/** Most sounds allowed at once. After that the faintest gives way. */
export const CROWD = 32;
type BedName = 'water' | 'falls' | 'night' | 'wind' | 'ride' | 'under' | 'tunnel' | ValleyBed;
interface BedPlan { tape: string; loud: number; ease: number; /** Speed of a second, offset copy, so the loop never lines up with itself. */ twin?: number; dull: number; bright: number }
const BEDS: Record<BedName, BedPlan> = {
  water: { tape: 'river', loud: 0.2, ease: 0.45, twin: 0.89, dull: 2600, bright: 11000 },
  falls: { tape: 'falls', loud: 0.26, ease: 0.45, twin: 0.93, dull: 900, bright: 9000 },
  night: { tape: 'night', loud: 0.1, ease: 1.4, dull: 5200, bright: 9000 },
  wind: { tape: 'wind', loud: 0.24, ease: 0.8, twin: 0.84, dull: 900, bright: 8000 },
  ride: { tape: 'ride', loud: 0.55, ease: 0.16, dull: 700, bright: 11000 },
  under: { tape: 'under', loud: 0.42, ease: 0.12, dull: 500, bright: 900 },
  tunnel: { tape: 'tunnel', loud: 0.24, ease: 0.3, dull: 900, bright: 5000 },
  meadow: { tape: 'valley meadow', loud: 0.2, ease: 1.6, twin: 0.87, dull: 2400, bright: 11000 }, bog: { tape: 'valley bog', loud: 0.24, ease: 1.6, dull: 2400, bright: 9000 },
  leaves: { tape: 'valley leaves', loud: 0.2, ease: 1.6, twin: 0.91, dull: 2600, bright: 11000 }, hollow: { tape: 'valley hollow', loud: 0.25, ease: 1.8, twin: 0.667, dull: 900, bright: 5000 },
  hush: { tape: 'valley hush', loud: 0.2, ease: 1.8, twin: 0.83, dull: 1400, bright: 10000 }, fifths: { tape: 'valley fifths', loud: 0.24, ease: 1.6, twin: 0.75, dull: 900, bright: 6000 },
  brink: { tape: 'valley brink', loud: 0.34, ease: 1.4, twin: 0.93, dull: 300, bright: 4000 },
  belly: { tape: 'valley belly', loud: 0.34, ease: 0.09, dull: 900, bright: 10000 }, flutter: { tape: 'valley flutter', loud: 0.26, ease: 0.12, dull: 1200, bright: 8000 },
};
const BED_NAMES = Object.keys(BEDS) as BedName[];
/** Where the wide sounds really come from, so they turn as you turn. */
const SOURCES: Partial<Record<BedName, P3[]>> = {
  falls: FALLS.map((f) => damPoint(f.angle, DAM.inner - 1, 2)),
  water: CREEK.slice(0, 7).map(([x, z]) => [x, 0, z]),
};
/** Three places somebody might be humming: by the fire, up on the crest, down on the willow bank. */
const HUMMERS: P3[] = [[PLACES.fire.x, 1, PLACES.fire.z], damPoint(0.2, DAM.inner, DAM.crest), [14, 1, 24.5]];
/** The browser's compressor quietly turns everything up. This takes it back out. */
const UNDO_MAKEUP = 0.624;
const CEILING = 0.88;
/** How much the town answers. */
const ROOM = 1.9;

interface Voice {
  start: number; end: number; loud: number; level: number; near: number; side: number;
  at?: P3; carry: number; tone: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode; sources: AudioScheduledSourceNode[];
}
interface Bed { level: GainNode; tone: BiquadFilterNode; pan: StereoPannerNode; sources: AudioBufferSourceNode[] }
/** `carry` below 1 brings something closer than it is: a bell is meant to be heard across town. */
interface How { at?: P3; when?: number; rate?: number; bright?: number; echo?: number; carry?: number }
interface Desk { ctx: AudioContext; mix: GainNode; veil: BiquadFilterNode; door: GainNode; room: ConvolverNode; roomLevel: GainNode; beds: GainNode; tune: GainNode; mm: PeriodicWave; hollow: PeriodicWave; choir: PeriodicWave }

/** Strengths go past 1 in a long rally. Loudness should not run away with them. */
const push = (strength: number) => (strength <= 1 ? Math.max(0, strength) : 1 + 0.22 * (strength - 1));
const vary = (cents: number) => 2 ** (((Math.random() * 2 - 1) * cents) / 1200);

const shelf = new Map<string, AudioBuffer>();
/** On a page that is being played, a tape that is not there yet is sent for. Tests and the listening room draw it on the spot. */
let patient = false;
const sentFor = new Map<string, Promise<AudioBuffer>>();
/** Have a tape drawn off the page's own thread, and laid on the shelf between two pictures. */
function send(name: string, take: number, soon = false): Promise<AudioBuffer> {
  const key = `${name} ${take}`, there = shelf.get(key), coming = sentFor.get(key);
  if (there) return Promise.resolve(there);
  // Asked for in a hurry after all: a second order goes to the front, and whichever is done first is used.
  if (coming && !soon) return coming;
  const tape = carved({ name: `tape/${name}/${take}`, args: [coarse ? 1 : 0] }, soon)
    .then((shape) => (shape ? sidesOf(shape, 'tape') : sliced(BOOK[name].draw(take), soon)))
    .then((drawn) => sliced(recording(drawn), soon))
    .then((buffer) => { const first = shelf.get(key) ?? buffer; shelf.set(key, first); return first; });
  sentFor.set(key, tape);
  return tape;
}
/** For the hands that carve: draw one tape as the page would have, and pack it like a shape. */
export function sculptTape(name: string, take: number, low: boolean, rate = 0): BufferGeometry {
  const was = coarse, shape = new BufferGeometry();
  coarse = low;
  try { packTape(shape, 'tape', rate ? finish(spaceTape(rate)) : make(name, take)); } finally { coarse = was; }
  return shape;
}
function packTape(shape: BufferGeometry, name: string, tape: Tape): void {
  tape.sides.forEach((side, i) => shape.setAttribute(`${name}-${i}`, new BufferAttribute(side, 1)));
  shape.setAttribute(`${name}-rate`, new BufferAttribute(new Float32Array([tape.rate]), 1));
}
type Drawn = Pick<Tape, 'sides' | 'rate' | 'length'>;
function sidesOf(shape: BufferGeometry, name: string): Drawn {
  const sides: Float32Array<ArrayBuffer>[] = [];
  for (let i = 0; shape.hasAttribute(`${name}-${i}`); i++) sides.push(shape.getAttribute(`${name}-${i}`).array as Float32Array<ArrayBuffer>);
  return { sides, length: sides[0]!.length, rate: shape.getAttribute(`${name}-rate`).getX(0) };
}
function tapeFor(name: string, take = 0): AudioBuffer {
  const key = `${name} ${take}`, ready = shelf.get(key);
  if (ready) return ready;
  const buffer = record(make(name, take));
  shelf.set(key, buffer);
  return buffer;
}
function* recording({ sides, rate, length }: Drawn): Generator<void, AudioBuffer> {
  const buffer = new AudioBuffer({ length, numberOfChannels: sides.length, sampleRate: rate });
  for (const [i, side] of sides.entries()) { yield; buffer.copyToChannel(side, i); }
  return buffer;
}
const record = (drawn: Drawn): AudioBuffer => finish(recording(drawn));
const OPENING_TAPES = ['space', 'roar', 'river', 'ride', 'tunnel', 'falls', 'night', 'wind', 'under'];
/** Pure sample drawing can run in the same worker as the town's other slow shapes. */
export function sculptOpeningSound(): BufferGeometry {
  const shape = new BufferGeometry();
  for (const name of OPENING_TAPES) packTape(shape, name, make(name));
  return shape;
}
export async function useOpeningSound(shape: BufferGeometry): Promise<void> {
  patient = true;
  for (const name of OPENING_TAPES) shelf.set(`${name} 0`, await sliced(recording(sidesOf(shape, name))));
  openingDone();
}
let openingDone: () => void;
const openingReady = new Promise<void>(ok => { openingDone = ok; });
/** No audio is played here: finish the sounds needed for the opening before offering the gate. */
export function prepareOpeningSound(): Promise<void> {
  if (typeof AudioBuffer === 'undefined') return Promise.resolve();
  stock();
  return openingReady;
}
let stocked = false;
/** Draw every tape in the background, so nothing has to wait when the lake lets go. */
function stock(): void {
  if (stocked || typeof AudioBuffer === 'undefined') return;
  stocked = true;
  draw(Object.entries(BOOK).filter(([name]) => !(name in VALLEY_BOOK)));
}
let outdoors = false;
/** Somebody has walked out of town: draw what it sounds like there, the same way. */
function stockValley(): void {
  if (outdoors || typeof AudioBuffer === 'undefined') return;
  outdoors = true;
  draw(Object.entries(VALLEY_BOOK));
}
function draw(book: [string, Recipe][]): void {
  const todo = book.flatMap(([name, { takes }]) => Array.from({ length: takes }, (_, take) => ({ name, take })));
  // The game has its opening tapes already. Without them they come first.
  todo.sort((a,b) => Number(!OPENING_TAPES.includes(a.name)) - Number(!OPENING_TAPES.includes(b.name)));
  setTimeout(() => {
    for (const { name, take } of todo) void send(name, take).then(() => { if (OPENING_TAPES.every((name) => shelf.has(`${name} 0`))) openingDone(); });
  }, 0);
}

export class Sound implements Ears {
  private desk: Desk | null = null;
  private readonly makeContext: () => AudioContext;
  private readonly lastTake = new Map<string, number>();
  private readonly running = new Map<BedName, Bed>();
  private readonly want: Record<BedName, number> = { water: 0, falls: 0, night: 0, wind: 0, ride: 0, under: 0, tunnel: 0, meadow: 0, bog: 0, leaves: 0, hollow: 0, hush: 0, fifths: 0, brink: 0, belly: 0, flutter: 0 };
  private voices: Voice[] = [];
  private readonly here: P3 = [0, 2, 12];
  private readonly ahead: P3 = [0, 0, -1];
  private muted = false;
  private hushed = false;
  private resting = false;
  private wokeAt = 0;
  private lookedAt = -1;
  /** Seconds between asking for a sound and hearing it. Wireless headphones are the reason this exists. */
  private late = 0;
  private lastSlap = 0;
  private nextTune = 0;
  private nextOwl = 0;
  private lastBite = 0;
  private readonly singers: { level: GainNode; sources: OscillatorNode[] }[] = [];
  private humming: { osc: OscillatorNode; rub: BiquadFilterNode; level: GainNode; until: number } | null = null;

  constructor(makeContext = (): AudioContext => new AudioContext({ latencyHint: 'interactive' })) {
    this.makeContext = makeContext;
    stock();
  }

  private visitorContext: AudioContext | null = null;

  /** Explicitly armed by the visitor. The ordinary sound desk sleeps when the tab is hidden. */
  armVisitor(yes: boolean): void {
    if (yes && !this.visitorContext) {
      this.visitorContext = this.makeContext();
      void this.visitorContext.resume().catch(() => {});
    } else if (!yes && this.visitorContext) {
      void this.visitorContext.close().catch(() => {});
      this.visitorContext = null;
    }
  }

  visitor(): void {
    const ctx = this.visitorContext;
    this.visitorContext = null;
    if (!ctx) return;
    if (this.muted) { void ctx.close().catch(() => {}); return; }
    const note = ctx.createBufferSource(), level = ctx.createGain();
    note.buffer = tapeFor('log 52'); level.gain.value = 0.085;
    note.connect(level).connect(ctx.destination); note.start();
    note.onended = () => { void ctx.close().catch(() => {}); };
  }

  get awake(): boolean { return this.desk !== null && (this.desk.ctx.state === 'running' || this.resting); }

  private laid: Desk | null = null;
  /** Set the desk up before the first press, so that the press itself is only a press. It stays silent: a browser lets nothing sound before that. */
  *prepare(): Generator<void> {
    if (this.desk || typeof AudioContext === 'undefined') return;
    const ctx = this.makeContext();
    yield;
    if (!this.desk) this.laid = this.build(ctx);
  }

  wake(): void {
    if (!this.desk) {
      this.desk = this.laid ?? this.build(this.makeContext());

      this.wokeAt = performance.now();
      this.lastSlap = this.nextTune = this.desk.ctx.currentTime;
      this.nextOwl = this.lastSlap + 6;
      document.addEventListener('visibilitychange', () => this.settle());
      for (const name of BED_NAMES) this.tend(name);
    }
    this.settle();
    const { ctx } = this.desk;
    if (this.resting || ctx.state === 'running') return;
    // Anything booked while the browser was holding us silent is out of date by now.
    if (performance.now() - this.wokeAt > 1000) this.forget();
    this.wokeAt = performance.now();
    ctx.resume().catch(() => {});
  }

  mute(on: boolean): void {
    this.muted = on;
    this.settle();
  }

  hush(on: boolean): void {
    this.hushed = on;
    if (on) this.quietTune();
  }

  listen(at: P3, forward: P3): void {
    for (const i of [0, 1, 2] as const) { this.here[i] = at[i]; this.ahead[i] = forward[i]; }
    if (!this.desk || this.resting) return;
    const { ctx } = this.desk, now = ctx.currentTime;
    if (now - this.lookedAt < 0.07) return;
    this.lookedAt = now;
    this.late += (Math.min(0.4, ctx.outputLatency || 0) - this.late) * (this.late ? 0.05 : 1);
    for (const v of this.voices) {
      const { near, side } = this.place(v.at, v.carry);
      if (Math.abs(near - v.near) > 0.02 * v.near) v.gain.gain.setTargetAtTime(v.level * (v.near = near), now, 0.05);
      if (Math.abs(side - v.side) > 0.02) v.pan.pan.setTargetAtTime((v.side = side), now, 0.05);
    }
    for (const name of ['falls', 'water'] as const) {
      const bed = this.running.get(name);
      if (!bed) continue;
      let sum = 0, all = 0;
      for (const p of SOURCES[name] ?? []) { const { near, side } = this.place(p); sum += near * near * side; all += near * near; }
      bed.pan.pan.setTargetAtTime((0.8 * sum) / all, now, 0.12);
    }
    this.nightLife(now);
  }

  beds(levels: Partial<Record<BedName, number>>): void {
    if (!outdoors && VALLEY_BEDS.some((name) => levels[name])) stockValley();
    for (const name of BED_NAMES) {
      const level = levels[name];
      if (level === undefined || level === this.want[name] || (level && Math.abs(level - this.want[name]) < 0.004)) continue;
      this.want[name] = clamp(level);
      this.tend(name);
    }
  }

  log(midi: number, at: P3, strength: number, when = 0): void {
    const note = SCALE.reduce<number>((best, n) => (Math.abs(n - midi) < Math.abs(best - midi) ? n : best), SCALE[0]), f = hz(midi), hit = push(strength);
    // A gentle tap only sounds the note. A hard one lets out the wood.
    const level = 0.4 * hit ** 0.8 * clamp((330 / f) ** 0.28, 0.75, 1.35) * vary(90), rate = (f / hz(note)) * vary(1.4);
    this.play(`log ${note}`, level, { at, when, rate, bright: clamp(f * (2 + 15 * hit), 700, 16000), echo: 0.24 });
    // In a long rally the rim begins to ring an octave above itself.
    if (hit > 1.04 && BOOK[`log ${note + 12}`]) this.play(`log ${note + 12}`, level * 2.2 * (hit - 1), { at, when, rate, echo: 0.4 });
  }

  bell(at: P3, strength: number, when = 0): void {
    const hit = push(strength);
    this.play('bell', 0.8 * hit ** 0.7, { at, when, bright: 1100 + 12000 * hit, echo: 0.34, carry: 0.4 });
  }

  slap(at: P3, strength: number, on: 'water' | 'wood' | 'ground'): void {
    this.stir();
    const hit = push(strength);
    this.play(`slap ${on}`, (on === 'ground' ? 0.55 : 0.62) * (0.35 + 0.65 * hit), { at, rate: vary(70) * (1.08 - 0.1 * hit), bright: 2600 + 13000 * hit, echo: 0.26 });
  }

  hill(at: P3, sound: 'foot' | 'snore' | 'sneeze'): void {
    if (sound === 'sneeze') this.play('voice sneeze', .88, { at, rate: .49, carry: .34 });
    else if (sound === 'snore') {
      this.play('voice effort', .27, { at, rate: .28, bright: 420 });
      this.play('leaves', .25, { at, rate: .42, when: 1.2 });
    } else {
      this.play('whomp', .66, { at, rate: .56, bright: 280, carry: .3 });
      this.play('slap ground', .46, { at, rate: .38, bright: 940, carry: .45 });
    }
  }

  splash(at: P3, size: number): void {
    const big = clamp(size);
    if (big > 0.7) this.play('splash big', 0.85 * push(size), { at, rate: vary(50), echo: 0.24 });
    else if (big > 0.28) this.play('splash middle', 0.25 + 0.4 * big, { at, rate: vary(80) * (1.12 - 0.24 * big) });
    else this.play('splash small', 0.1 + 0.6 * big, { at, rate: vary(120) });
  }

  closing(at: P3, seconds: number): void {
    if (!this.desk || this.resting || seconds < 0.05) return;
    const { ctx, beds } = this.desk, start = ctx.currentTime, land = start + seconds;
    const voice = this.strip(start, seconds + 0.03, 0.5, { at, echo: 0.12, carry: 0.6 });
    if (!voice) return;
    // Waves are few and this is what you play by, so it is the last thing to give way.
    voice.loud = 9;
    const shape = closingShape(seconds), swell = this.gain(0, voice.tone), sing = this.gain(0.055, swell);
    // Hiss, and inside the hiss a whistle like wind over a bottle, which is where the pitch comes from.
    const [hiss, whistle] = [{ q: 1.6, loud: 0.9, path: shape.colour }, { q: 22, loud: 2.6, path: shape.tone }].map(({ q, loud, path }) => {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = q;
      band.frequency.setValueCurveAtTime(path, start, seconds);
      band.connect(this.gain(loud, swell));
      return band;
    });
    swell.gain.setValueCurveAtTime(shape.loud, start, seconds);
    swell.gain.linearRampToValueAtTime(0, land + 0.012);
    // It starts all around you and ends on a point.
    for (const side of [-1, 1]) {
      const noise = ctx.createBufferSource(), ear = ctx.createStereoPanner(), tone = ctx.createOscillator();
      noise.buffer = tapeFor('hiss');
      noise.loop = true;
      ear.pan.setValueCurveAtTime(shape.wide.map((w) => w * side), start, seconds);
      noise.connect(ear);
      ear.connect(hiss);
      ear.connect(whistle);
      noise.start(start, side > 0 ? 1.3 : 0);
      tone.frequency.setValueCurveAtTime(shape.tone.map((f) => f * (side > 0 ? 1.5 : 1)), start, seconds);
      tone.connect(sing);
      tone.start(start);
      voice.sources.push(noise, tone);
    }
    for (const s of voice.sources) s.stop(land + 0.02);
    // The town holds its breath.
    beds.gain.setTargetAtTime(1 - 0.6 * voice.near, start + seconds * 0.3, seconds * 0.28);
    beds.gain.setTargetAtTime(1, land + 0.05, 0.4);
  }

  whomp(at: P3, strength: number): void {
    const hit = push(strength);
    this.play('whomp', 0.34 + 0.4 * hit, { at, rate: 1.1 - 0.12 * hit, echo: 0.2, carry: 0.6 });
  }

  roar(): void {
    this.stir();
    this.play('roar', 1.2, { echo: 0.1 });
  }

  chew(hum: number, depth: number): void {
    if (!this.desk || this.resting) return;
    const { ctx, mix, hollow } = this.desk, now = ctx.currentTime, bite = clamp(depth);
    if (now - this.lastBite > 0.058 + 0.05 * Math.random()) {
      this.lastBite = now;
      this.play('crunch', 0.12 + 0.3 * bite, { rate: 0.8 + 0.4 * Math.random(), bright: 5000 + 9000 * bite, echo: 0.08 });
    }
    if (!this.humming || now >= this.humming.until) {
      const level = this.gain(0, mix), osc = ctx.createOscillator(), rub = ctx.createBiquadFilter(), dust = ctx.createBufferSource();
      osc.setPeriodicWave(hollow);
      osc.frequency.value = hz(hum);
      osc.connect(level);
      dust.buffer = tapeFor('hiss');
      dust.loop = true;
      rub.type = 'bandpass';
      rub.Q.value = 7;
      dust.connect(rub).connect(this.gain(1.1, level));
      osc.start();
      dust.start();
      osc.onended = () => dust.stop();
      this.humming = { osc, rub, level, until: 0 };
    }
    const h = this.humming, f = hz(hum);
    h.osc.frequency.setTargetAtTime(f, now, 0.025);
    h.rub.frequency.setTargetAtTime(f * 3.95, now, 0.025);
    // It rings only while you rub.
    h.level.gain.cancelScheduledValues(now);
    h.level.gain.setTargetAtTime((0.07 + 0.09 * bite) * clamp((200 / f) ** 0.3, 0.7, 1.5), now, 0.03);
    h.level.gain.setTargetAtTime(0, now + 0.13, 0.09);
    h.until = now + 0.9;
    h.osc.stop(now + 1);
  }

  thunk(at: P3, strength: number): void { this.play('thunk', 0.72 * (0.4 + 0.6 * push(strength)), { at, rate: vary(40), echo: 0.24 }); }
  creak(at: P3, strength: number): void { this.play('creak', 0.34 * (0.3 + 0.7 * push(strength)), { at, rate: vary(260) * (1.1 - 0.35 * clamp(strength)), bright: 1800 + 7000 * clamp(strength), echo: 0.3 }); }

  breach(at: P3, size: number): void {
    this.creak(at, 0.8);
    this.play('crunch', 0.54, { at, when: 0.17, rate: 0.74, echo: 0.31 });
    this.play('thunk', 0.39, { at, when: 0.21, rate: 0.72 });
    if (size > 0.04) {
      this.play('roar', 0.58 * size, { at, when: 0.24, rate: 1.09, echo: 0.29 });
      this.play('splash big', 0.45 * size, { at, when: 1.14, rate: 0.89 });
    }
  }

  dig(at: P3, on: 'grass' | 'sand' | 'water'): void {
    if (on === 'water') this.play('splash small', 0.23, { at, rate: vary(160) });
    else if (on === 'sand') this.play('step grass', 0.23, { at, rate: 0.59 * vary(95), bright: 2800 });
    else this.play('crunch', 0.19, { at, rate: 0.68 * vary(140), bright: 1900 });
    this.play('slap ground', 0.1, { at, when: 0.07, rate: vary(110) });
  }

  step(at: P3, on: 'wood' | 'grass' | 'stone' | 'water' | 'snow', speed: number): void {
    const level = { wood: 0.17, grass: 0.1, stone: 0.11, water: 0.17, snow: 0.12 }[on];
    if (on === 'snow' && !shelf.has('step snow 0')) on = 'grass';
    this.play(`step ${on}`, level * clamp(0.4 + 0.12 * speed, 0.4, 1) * vary(200), { at, rate: vary(130), echo: 0.12 });
  }

  // ---- out in the valley

  /** Something from the valley's own shelf, if it has been drawn yet. */
  private outside(name: string, level: number, how: How): void { stockValley(); if (shelf.has(`${name} 0`) && shelf.has(`${name} ${VALLEY_BOOK[name]!.takes - 1}`)) this.play(name, level, how); }
  /** Skipping off water: higher and shorter every time. */
  skim(at: P3, speed: number, n: number): void { this.play('slap water', 0.2 + 0.02 * Math.min(15, speed), { at, rate: Math.min(1.9, 1.05 + n * 0.13) * vary(50), bright: 9000 }); this.play('splash small', 0.24, { at, when: 0.03, rate: 1.2 }); }
  /** A sling with somebody in it: the wood says so, more and more often, and then it lets go. */
  windUp(at: P3): void { [0, 0.34, 0.62, 0.86, 1.06, 1.22].forEach((when, i) => this.play('creak', 0.16 + 0.045 * i, { at, when, rate: 0.62 + 0.09 * i, bright: 2600 + 900 * i, echo: 0.3 })); }
  twang(at: P3): void { this.outside('twang', 0.85, { at, rate: vary(60), echo: 0.4 }); this.play('thunk', 0.4, { at, rate: 0.8 }); }
  leafOpen(at: P3): void { this.outside('leaf pop', 0.5, { at, rate: vary(80) }); this.play('leaves', 0.12, { at, rate: 1.5 }); }
  leafShut(at: P3): void { this.outside('leaf pop', 0.24, { at, rate: 1.5 * vary(80) }); }
  heap(at: P3): void { this.outside('rustle', 0.8, { at, rate: vary(70), echo: 0.15 }); }
  bonk(at: P3, speed: number): void { this.play('thunk', Math.min(0.8, 0.25 + speed * 0.03), { at, rate: 0.9 * vary(80) }); this.play('voice huh', 0.3, { at, when: 0.1, rate: vary(80) }); }
  cloud(at: P3): void { this.outside('carried', 0.4, { at, echo: 0.8 }); }

  voice(at: P3, mood: 'effort' | 'yelp' | 'happy' | 'huh' | 'sneeze' | 'hello'): void {
    const level = { effort: 0.24, yelp: 0.28, happy: 0.26, huh: 0.26, sneeze: 0.34, hello: 0.3 }[mood];
    this.play(`voice ${mood}`, level, { at, rate: vary(110), echo: 0.2 });
  }

  companion(at: P3, mood: 'chirp' | 'think' | 'glad' | 'hello' | 'bye'): void { this.play(`companion ${mood}`, mood === 'think' ? 0.07 : 0.11, { at, echo: 0.4 }); }
  frog(at: P3): void { this.play('frog', 0.36, { at, echo: 0.3 }); }
  ui(kind: 'tap' | 'open' | 'close' | 'yes' | 'ghost'): void { this.play(`ui ${kind}`, { tap: 0.07, open: 0.09, close: 0.08, yes: 0.13, ghost: 0.045 }[kind], { echo: 0.1 }); }

  /** Low and slow, from the roots up: eight throats the size of rooms, then the leaves. */
  chord(strength: number): void {
    if (!this.desk || this.resting) return;
    this.stir();
    const { ctx, choir } = this.desk, start = ctx.currentTime, hit = push(strength), at: P3 = [TREE.x, 10, TREE.z];
    const voice = this.strip(start, 9, 0.5 * (0.4 + 0.6 * hit), { echo: 0.45 });
    if (!voice) return;
    voice.loud = 5;
    voice.pan.pan.value = this.place(at).side * 0.5;
    voice.tone.frequency.setValueAtTime(230, start);
    voice.tone.frequency.exponentialRampToValueAtTime(700 + 1700 * hit, start + 2.9);
    voice.tone.frequency.exponentialRampToValueAtTime(260, start + 8.5);
    const ears = [-0.6, 0.6].map((side) => { const ear = ctx.createStereoPanner(); ear.pan.value = side; ear.connect(voice.tone); return ear; });
    [38, 45, 50, 57, 62, 66, 69, 76].forEach((midi, i) => {
      const enters = start + i * 0.24;
      ears.forEach((ear, side) => {
        const osc = ctx.createOscillator(), swell = this.gain(0, ear);
        osc.setPeriodicWave(choir);
        osc.frequency.setValueAtTime(hz(midi) * 0.985, enters);
        osc.frequency.setTargetAtTime(hz(midi) * (side ? 1.0022 : 0.9978), enters, 0.16);
        // One ear always leads, so the pair can beat slowly without ever cancelling on a single speaker.
        swell.gain.setTargetAtTime(((i + side) % 2 ? 0.14 : 0.24) / (1 + i * 0.16), enters, 0.42);
        swell.gain.setTargetAtTime(0, start + 3.1 + i * 0.1, 1.15);
        osc.connect(swell);
        osc.start(enters);
        osc.stop(start + 9);
        voice.sources.push(osc);
      });
    });
    this.play('creak', 0.16 * hit, { at, rate: 0.42, bright: 900, echo: 0.6 });
    this.play('leaves', 0.3 * hit, { at: [TREE.x, TREE.crownLow + 6, TREE.z], when: 1.3, carry: 0.3, echo: 0.4 });
  }

  /** The wires themselves, for a sound that goes on for as long as something in the world does. Null while nobody listens. */
  tap(): { ctx: AudioContext; mix: AudioNode; room: AudioNode; choir: PeriodicWave; near(at: P3, carry?: number): { near: number; side: number; clear: number } } | null {
    if (!this.desk || this.resting) return null;
    const { ctx, mix, room, choir } = this.desk;
    return { ctx, mix, room, choir, near: (at, carry) => this.place(at, carry) };
  }

  // ---- inside

  private build(ctx: AudioContext): Desk {
    const node = (value: number, to: AudioNode) => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
    const door = node(1, ctx.destination), shaper = ctx.createWaveShaper(), squeeze = ctx.createDynamicsCompressor(), veil = ctx.createBiquadFilter();
    // Straight up to 0.6, then it bends, and it can never pass the ceiling.
    shaper.curve = Float32Array.from({ length: 4097 }, (_, i) => { const x = (i / 2048 - 1) * 2, a = Math.abs(x), knee = CEILING - 0.6; return Math.sign(x) * (a < 0.6 ? a : 0.6 + knee * Math.tanh((a - 0.6) / knee)); });
    shaper.connect(door);
    Object.entries({ threshold: -11, knee: 8, ratio: 8, attack: 0.004, release: 0.24 }).forEach(([key, value]) => { squeeze[key as 'ratio'].value = value; });
    // A new compressor starts clamped shut and takes a sixth of a second to open, which would swallow the very first sound
    // of the game. So the first moments go round it, by a path of the same length.
    const squeezed = node(0, shaper), straight = node(0.5, shaper), wait = ctx.createDelay(0.1), open = ctx.currentTime + 0.3;
    wait.delayTime.value = 0.006;
    wait.connect(straight);
    squeezed.gain.setValueAtTime(0, open);
    squeezed.gain.linearRampToValueAtTime(0.5 * UNDO_MAKEUP, open + 0.01);
    straight.gain.setValueAtTime(0.5, open);
    straight.gain.linearRampToValueAtTime(0, open + 0.01);
    squeeze.connect(squeezed);
    veil.type = 'lowpass';
    veil.frequency.value = 20000;
    veil.Q.value = -2;
    veil.connect(squeeze);
    veil.connect(wait);
    const mix = node(0.8, veil), room = ctx.createConvolver(), roomLevel = node(ROOM, mix);
    // Every other tape may run at its own speed, but a browser refuses a room that does not match the sound card.
    if (ctx.sampleRate === 48000 && (!patient || shelf.has('space 0'))) room.buffer = tapeFor('space');
    else if (!patient) room.buffer = record(finish(spaceTape(ctx.sampleRate)));
    else void carved({ name: 'tape/space/0', args: [0, ctx.sampleRate] }, true)
      .then((shape) => (shape ? sidesOf(shape, 'tape') : sliced(spaceTape(ctx.sampleRate), true))).then((drawn) => sliced(recording(drawn), true)).then((buffer) => { room.buffer = buffer; });
    room.connect(roomLevel);
    const tune = node(1, mix);
    tune.connect(node(0.9, room));
    const wave = (parts: number[]) => ctx.createPeriodicWave(new Float32Array(parts.length + 1), Float32Array.from([0, ...parts]));
    return {
      ctx, mix, veil, door, room, roomLevel, tune, beds: node(1, mix),
      mm: wave([1, 0.42, 0.16, 0.05, 0.03, 0.02]), hollow: wave([1, 0.1, 0.34, 0.05, 0.13, 0.02, 0.05]), choir: wave([1, 0.55, 0.42, 0.26, 0.2, 0.13, 0.1, 0.07, 0.05, 0.04]),
    };
  }

  private gain(value: number, to: AudioNode): GainNode {
    const g = this.desk!.ctx.createGain();
    g.gain.value = value;
    g.connect(to);
    return g;
  }

  /** Awake, unless muted or nobody is looking. Then stop the engine too, because a phone has a battery. */
  private settle(): void {
    if (!this.desk) return;
    const rest = this.muted || document.hidden, { ctx, door } = this.desk;
    if (rest === this.resting) return;
    this.resting = rest;
    door.gain.setTargetAtTime(rest ? 0 : 1, ctx.currentTime, rest ? 0.03 : 0.1);
    if (rest) setTimeout(() => { if (this.resting) { this.forget(); void ctx.suspend(); } }, 250);
    else ctx.resume().catch(() => {});
  }

  private forget(): void {
    const now = this.desk!.ctx.currentTime;
    for (const v of [...this.voices]) this.cut(v, now);
    this.quietTune();
    this.nextTune = this.nextOwl = now + 20;
  }

  private cut(v: Voice, at: number): void {
    v.gain.gain.cancelScheduledValues(at);
    v.gain.gain.setTargetAtTime(0, at, 0.012);
    for (const s of v.sources) s.stop(at + 0.08);
    this.voices.splice(this.voices.indexOf(v), 1);
  }

  /** Where something is, as far as ears care. */
  private place(at?: P3, carry = 1): { near: number; side: number; clear: number } {
    if (!at) return { near: 1, side: 0, clear: 1 };
    const [dx, dy, dz] = [at[0] - this.here[0], at[1] - this.here[1], at[2] - this.here[2]], d = Math.hypot(dx, dy, dz) || 0.001, [fx, fy, fz] = this.ahead;
    const front = (dx * fx + dy * fy + dz * fz) / d, right = (dx * -fz + dz * fx) / (d * (Math.hypot(fx, fz) || 1));
    return { near: reach(d * carry), side: 0.85 * right * smoothstep(0.3, 4, d), clear: (1 / (1 + ((d * carry) / 55) ** 1.5)) * (front < 0 ? 1 + 0.45 * front : 1) };
  }

  /** One channel on the desk, or nothing if it would not be heard over everyone else. */
  private strip(start: number, length: number, level: number, { at, bright = 18000, echo = 0.2, carry = 1 }: How): Voice | null {
    const { ctx, mix, room } = this.desk!, { near, side, clear } = this.place(at, carry), loud = level * near;
    // Half a valley away nobody hears a pond, and it must not take a voice from what is close.
    if (loud < 0.0015 || (at && Math.hypot(at[0] - this.here[0], at[1] - this.here[1], at[2] - this.here[2]) * carry > 160)) return null;
    this.voices = this.voices.filter((v) => v.end > ctx.currentTime);
    const sounding = this.voices.filter((v) => v.start <= start && v.end > start);
    if (sounding.length >= CROWD) {
      const left = (v: Voice) => v.loud * Math.exp((-3 * (start - v.start)) / (v.end - v.start)), faintest = sounding.reduce((a, b) => (left(b) < left(a) ? b : a));
      if (left(faintest) > loud) return null;
      this.cut(faintest, start);
    }
    const tone = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    tone.type = 'lowpass';
    tone.Q.value = -3;
    tone.frequency.value = Math.min(20000, bright * clear);
    gain.gain.value = loud;
    pan.pan.value = side;
    tone.connect(gain).connect(pan).connect(mix);
    // Far things are mostly echo.
    pan.connect(this.gain(echo * (2 - near), room));
    const voice: Voice = { start, end: start + length, loud, level, near, side, at, carry, tone, gain, pan, sources: [] };
    this.voices.push(voice);
    return voice;
  }

  private play(name: string, level: number, how: How = {}): void {
    if (!this.desk || this.resting) return;
    const { ctx } = this.desk, { when = 0, rate = 1 } = how, start = ctx.currentTime + Math.max(0, when - this.late), { takes } = BOOK[name];
    let take = Math.floor(Math.random() * takes);
    if (take === this.lastTake.get(name)) take = (take + 1) % takes;
    if (patient && !shelf.has(`${name} ${take}`)) {
      const there = Array.from({ length: takes }, (_, i) => i).find((i) => shelf.has(`${name} ${i}`));
      if (there === undefined) {
        // It must never hold a picture up. If it comes while it still belongs to what happened, it is heard.
        const asked = ctx.currentTime;
        void send(name, take, true).then(() => { const late = ctx.currentTime - asked; if (late < when + 0.2) this.play(name, level, { ...how, when: Math.max(0, when - late) }); });
        return;
      }
      take = there;
    }
    this.lastTake.set(name, take);
    const buffer = tapeFor(name, take), voice = this.strip(start, buffer.duration / rate, level, how);
    if (!voice) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(voice.tone);
    source.start(start);
    voice.sources.push(source);
  }

  private tend(name: BedName): void {
    if (!this.desk) return;
    const { ctx, beds, mix, veil, roomLevel } = this.desk, plan = BEDS[name], level = this.want[name], now = ctx.currentTime;
    let bed = this.running.get(name);
    if (!bed) {
      if (!level) return;
      // Nothing in the valley is worth holding up a frame for: it comes in when it has been drawn.
      if (name in this.want && plan.tape.startsWith('valley') && !shelf.has(`${plan.tape} 0`)) { this.want[name] = 0; return; }
      const pan = ctx.createStereoPanner(), gain = this.gain(0, pan), tone = ctx.createBiquadFilter();
      // Under water you hear the under-water bed through nothing.
      pan.connect(name === 'under' ? mix : beds);
      tone.frequency.value = plan.dull;
      tone.connect(gain);
      const sources = (plan.twin ? [1, plan.twin] : [1]).map((rate, i) => {
        const source = ctx.createBufferSource();
        source.buffer = tapeFor(plan.tape);
        source.loop = true;
        source.playbackRate.value = rate;
        source.connect(tone);
        source.start(now, i ? source.buffer.duration * 0.43 : 0);
        return source;
      });
      this.running.set(name, (bed = { level: gain, tone, pan, sources }));
    }
    bed.level.gain.setTargetAtTime(plan.loud * level ** 1.4, now, plan.ease);
    bed.tone.frequency.setTargetAtTime(plan.dull * (plan.bright / plan.dull) ** level, now, plan.ease);
    if (name === 'belly' || name === 'flutter') bed.sources[0].playbackRate.setTargetAtTime(0.7 + 0.55 * level, now, 0.12);
    if (name === 'ride') bed.sources[0].playbackRate.setTargetAtTime(0.72 + 0.46 * level, now, 0.2);
    if (name === 'tunnel') roomLevel.gain.setTargetAtTime(ROOM * (1 + 1.3 * level), now, 0.2);
    if (name === 'under') veil.frequency.setTargetAtTime(20000 * (420 / 20000) ** level, now, level ? 0.15 : 0.05);
  }

  /** Somebody is playing, so the town stops humming. */
  private stir(): void {
    if (!this.desk) return;
    this.lastSlap = this.desk.ctx.currentTime;
    this.quietTune();
  }

  private quietTune(): void {
    if (!this.desk) return;
    const now = this.desk.ctx.currentTime;
    for (const { level, sources } of this.singers.splice(0)) {
      level.gain.setTargetAtTime(0, now, 0.25);
      for (const s of sources) s.stop(now + 1.6);
    }
  }

  private nightLife(now: number): void {
    const dark = this.want.night;
    if (dark < 0.25) return;
    if (now > this.nextOwl) {
      const [x, , z] = this.here, turn = Math.random() * TAU;
      this.play('owl', 0.1 * dark, { at: [x + Math.sin(turn) * 12, 14, z + Math.cos(turn) * 12], bright: 1500, echo: 0.9 });
      this.nextOwl = now + 24 + 40 * Math.random();
    }
    if (this.hushed || now - this.lastSlap < 20 || now < this.nextTune) return;
    this.singers.length = 0;
    const notes = phrase(Math.random), long = notes[notes.length - 1].at + notes[notes.length - 1].long, who = Math.floor(Math.random() * 3);
    this.sing(notes, now + 0.1, HUMMERS[who]);
    let rest = long;
    // Sometimes the other side of town knows the rest of it.
    if (Math.random() < 0.4) { this.sing(answer(notes), now + long + 1.4, HUMMERS[(who + 1) % 3]); rest += long + 1.4; }
    this.nextTune = now + rest + 11 + 14 * Math.random();
  }

  private sing(notes: Note[], start: number, at: P3): void {
    const { ctx, tune, mm } = this.desk!, ear = ctx.createStereoPanner(), cut = this.gain(1, ear), level = this.gain(0, cut), osc = ctx.createOscillator(), sway = ctx.createOscillator(), depth = ctx.createGain();
    ear.pan.value = this.place(at).side;
    ear.connect(tune);
    osc.setPeriodicWave(mm);
    osc.connect(level);
    sway.frequency.value = 4.6;
    depth.gain.value = 0;
    sway.connect(depth).connect(osc.detune);
    osc.frequency.setValueAtTime(hz(notes[0].midi) * 0.96, start);
    for (const n of notes) {
      const t = start + n.at;
      osc.frequency.setTargetAtTime(hz(n.midi), t, 0.045);
      level.gain.setTargetAtTime(0.032, t, 0.13);
      level.gain.setTargetAtTime(0.009, t + n.long * 0.7, 0.14);
      depth.gain.setTargetAtTime(2, t, 0.05);
      depth.gain.setTargetAtTime(13, t + 0.4, 0.3);
    }
    const end = start + notes[notes.length - 1].at + notes[notes.length - 1].long;
    level.gain.setTargetAtTime(0, end - 0.5, 0.35);
    for (const s of [osc, sway]) { s.start(start); s.stop(end + 2); }
    this.singers.push({ level: cut, sources: [osc, sway] });
  }
}
