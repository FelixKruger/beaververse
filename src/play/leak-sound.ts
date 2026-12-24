// What a dam full of holes sounds like. Every open hole hums its own note, and because water that cannot get out here gets out there,
// all of them climb together when one is stopped. When it is held for long enough they come home to one chord.
import type { Sound } from './sound.ts';
import { hz } from './sound.ts';
import { tier } from '../engine/quality.ts';
import type { P3 } from '../../shared/plan.ts';

export interface Hum { p: number; at: P3; midi: number; /** 0 to 1. */ press: number; held: boolean; choke: boolean; /** The waterfall that stays: water, and only a memory of its note. */ calm: boolean }
interface Voice { osc: OscillatorNode; reed: GainNode; hiss: GainNode; tone: BiquadFilterNode; breath: BiquadFilterNode; level: GainNode; pan: StereoPannerNode; stop(): void }
const VOICES = tier === 'low' ? 4 : 7;
/** How far the notes climb while everything else is stopped, in semitones. All of them by the same, so they stay friends. */
export const CLIMB = 5;
export const bendOf = (press: number): number => CLIMB * Math.max(0, press - 0.22) / 0.72;

/** The notes of the chord: every hole that was held, the last one, and the ground under them. Low ones first. All of them are in one scale, so any of them go together. */
export function chordOf(notes: readonly number[]): number[] {
  const all = new Set(notes);
  // Two holes are not much of a chord, so the dam fills in what is missing: the root, its fifth, and the third that makes it warm.
  for (const n of [38, 45, 50]) all.add(n);
  if (![54, 66, 78].some((n) => all.has(n))) all.add(66);
  return [...all].sort((a, b) => a - b);
}

export class LeakSound {
  private readonly ears: Sound;
  private readonly voices = new Map<number, Voice>();
  private noise: AudioBuffer | null = null;
  private at = 0;
  constructor(ears: Sound) { this.ears = ears; }

  private hush(ctx: AudioContext): AudioBuffer {
    if (this.noise && this.noise.sampleRate === ctx.sampleRate) return this.noise;
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
    let low = 0;
    for (let i = 0; i < d.length; i++) { const v = Math.random() * 2 - 1; low += (v - low) * 0.35; d[i] = low * 1.6; }
    return (this.noise = b);
  }

  /** A few times a second: who hums, how high and how hard. */
  hum(list: readonly Hum[], time: number): void {
    if (time - this.at < 0.07 && time >= this.at) return;
    this.at = time;
    const tap = this.ears.tap();
    if (!tap) { for (const [p, v] of this.voices) { v.stop(); this.voices.delete(p); } return; }
    const { ctx } = tap, now = ctx.currentTime, near = list.map((h) => ({ h, ...tap.near(h.at) })).filter((e) => e.near > 0.03).sort((a, b) => b.near - a.near).slice(0, VOICES), want = new Set(near.map((e) => e.h.p));
    for (const [p, v] of this.voices) if (!want.has(p)) { v.stop(); this.voices.delete(p); }
    for (const { h, near: close, side, clear } of near) {
      let v = this.voices.get(h.p);
      if (!v) this.voices.set(h.p, (v = this.voice(ctx, tap.mix, tap.room, tap.choir)));
      const f = hz(h.midi + (h.calm ? 0 : bendOf(h.press))) * (h.held ? 1 + 0.012 * Math.sin(time * 41 + h.p) : 1), k = h.choke ? 0.3 : 1;
      v.osc.frequency.setTargetAtTime(f, now, 0.16); v.breath.frequency.setTargetAtTime(Math.min(9000, f * 4.2), now, 0.16);
      // Muffled under somebody, and small on the way out round the edges.
      v.tone.frequency.setTargetAtTime(Math.min(16000, h.held ? 300 + f * 1.1 : (1500 + 5200 * h.press) * clear + f), now, 0.08);
      v.reed.gain.setTargetAtTime(h.calm ? 0.02 : (h.held ? 0.16 : 0.05 + 0.12 * h.press) * k, now, 0.09);
      v.hiss.gain.setTargetAtTime((h.calm ? 0.10 : h.held ? 0.12 : 0.11 + 0.17 * h.press) * k, now, 0.09);
      v.level.gain.setTargetAtTime(close * Math.min(1, (330 / f) ** 0.25), now, 0.1); v.pan.pan.setTargetAtTime(side, now, 0.1);
    }
  }
  private voice(ctx: AudioContext, mix: AudioNode, room: AudioNode, choir: PeriodicWave): Voice {
    const osc = ctx.createOscillator(), src = ctx.createBufferSource(), reed = ctx.createGain(), hiss = ctx.createGain(), breath = ctx.createBiquadFilter(), tone = ctx.createBiquadFilter(), level = ctx.createGain(), pan = ctx.createStereoPanner(), echo = ctx.createGain();
    osc.setPeriodicWave(choir); src.buffer = this.hush(ctx); src.loop = true; breath.type = 'bandpass'; breath.Q.value = 1.1; tone.type = 'lowpass'; reed.gain.value = hiss.gain.value = level.gain.value = 0; echo.gain.value = 0.22;
    osc.connect(reed).connect(tone); src.connect(breath).connect(hiss).connect(tone); tone.connect(level).connect(pan).connect(mix); pan.connect(echo).connect(room);
    osc.start(); src.start(0, Math.random() * 1.5);
    return { osc, reed, hiss, tone, breath, level, pan, stop() { const t = ctx.currentTime; level.gain.cancelScheduledValues(t); level.gain.setTargetAtTime(0, t, 0.05); osc.stop(t + 0.4); src.stop(t + 0.4); osc.onended = () => { pan.disconnect(); echo.disconnect(); }; } };
  }

  private once(at: P3, carry: number, seconds: number, play: (ctx: AudioContext, to: AudioNode, t: number) => void, loud = 1): void {
    const tap = this.ears.tap();
    if (!tap) return;
    const { ctx } = tap, { near, side } = tap.near(at, carry);
    if (near < 0.02) return;
    const g = ctx.createGain(), pan = ctx.createStereoPanner(), echo = ctx.createGain();
    g.gain.value = near * loud; pan.pan.value = side * 0.8; echo.gain.value = 0.3;
    g.connect(pan).connect(tap.mix); pan.connect(echo).connect(tap.room);
    play(ctx, g, ctx.currentTime);
    setTimeout(() => { pan.disconnect(); echo.disconnect(); }, (seconds + 1) * 1000);
  }
  private slide(ctx: AudioContext, to: AudioNode, t: number, long: number, from: number, end: number, loud: number, type: OscillatorType = 'sine'): void {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(end, t + long);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + Math.min(0.012, long * 0.2)); g.gain.exponentialRampToValueAtTime(0.0008, t + long);
    o.connect(g).connect(to); o.start(t); o.stop(t + long + 0.02);
  }
  private gush(ctx: AudioContext, to: AudioNode, t: number, long: number, from: number, end: number, q: number, loud: number): void {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.hush(ctx); s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(end, t + long);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + long);
    s.connect(f).connect(g).connect(to); s.start(t, Math.random()); s.stop(t + long + 0.02);
  }

  /** A cork leaves in a hurry. */
  pop(at: P3): void { this.once(at, 0.45, 0.6, (c, to, t) => { this.slide(c, to, t, 0.09, 190 + Math.random() * 60, 900, 0.8); this.slide(c, to, t + 0.01, 0.22, 320, 120, 0.4); this.gush(c, to, t + 0.03, 0.5, 900, 2600, 0.8, 0.5); }); }
  /** A cork goes in, wet wood in wet wood, in three goes. */
  squeak(at: P3): void { this.once(at, 0.5, 0.7, (c, to, t) => { for (const [i, from] of [620, 760, 980].entries()) this.slide(c, to, t + i * 0.12, 0.1, from, from * 1.5, 0.12, 'sawtooth'); this.slide(c, to, t + 0.38, 0.1, 210, 110, 0.7); }); }
  /** A seat finds its hole. */
  sit(at: P3): void { this.once(at, 0.7, 0.5, (c, to, t) => { this.slide(c, to, t, 0.16, 150, 70, 0.7); this.gush(c, to, t, 0.4, 2400, 500, 1.4, 0.6); this.slide(c, to, t + 0.05, 0.22, 240, 520, 0.12, 'triangle'); }); }
  /** One lamp more. The dam knocks, a little higher each time. */
  count(n: number, at: P3): void { this.ears.log([50, 50, 57, 57, 62, 62, 66, 69][Math.max(0, Math.min(7, n - 1))]!, at, 0.62 + n * 0.05); this.ears.thunk(at, 0.3 + n * 0.05); }
  /** The whole dam leans on it. */
  groan(at: P3, strength: number): void { this.ears.creak(at, strength); this.once(at, 0.35, 1.6, (c, to, t) => { this.slide(c, to, t, 1.4, 52, 38, 0.35 * strength); this.slide(c, to, t + 0.2, 0.9, 78, 61, 0.12 * strength, 'triangle'); }); }

  /** Everything at once, and in tune. `strength` goes up when several stretches come home together. */
  chord(notes: readonly number[], at: P3, strength: number): void {
    const all = chordOf(notes), tap = this.ears.tap();
    if (!tap) return;
    all.forEach((n, i) => this.ears.log(n, at, 0.8, i * 0.05));
    this.once(at, 0.12, 7, (c, to, t) => {
      const tone = c.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.setValueAtTime(400, t); tone.frequency.exponentialRampToValueAtTime(3200, t + 0.7); tone.frequency.exponentialRampToValueAtTime(500, t + 5.8); tone.connect(to);
      all.forEach((midi, i) => {
        for (const side of [-1, 1]) {
          const o = c.createOscillator(), g = c.createGain(), pan = c.createStereoPanner(), on = t + i * 0.04;
          o.setPeriodicWave(tap.choir);
          // They come sliding down from wherever they had climbed to.
          o.frequency.setValueAtTime(hz(midi + CLIMB * 0.6), on); o.frequency.setTargetAtTime(hz(midi) * (1 + side * 0.0016), on, 0.09);
          pan.pan.value = side * 0.55; g.gain.setValueAtTime(0, on); g.gain.setTargetAtTime(0.34 / (all.length ** 0.5) / (1 + i * 0.1), on, 0.12); g.gain.setTargetAtTime(0, t + 2.6 + i * 0.06, 1.0);
          o.connect(g).connect(pan).connect(tone); o.start(on); o.stop(t + 6.5);
        }
      });
    }, 0.55 + 0.25 * strength);
  }
  /** The last hole lets go of everything. */
  blast(at: P3): void {
    this.ears.whomp(at, 1);
    this.once(at, 0.3, 2.4, (c, to, t) => { this.gush(c, to, t, 2.0, 240, 1500, 0.5, 1.15); this.gush(c, to, t + 0.03, 1.2, 2400, 5200, 0.6, 0.6); this.slide(c, to, t, 0.7, 130, 36, 1.0); this.slide(c, to, t, 0.16, 420, 90, 0.6); });
  }
  quiet(): void { for (const v of this.voices.values()) v.stop(); this.voices.clear(); }
}
