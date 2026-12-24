// What the far valley sounds like: one bed for each part of it, and the noises of getting about in it. Drawn in code like everything in sound.ts,
// and only once somebody has walked out of town.
import { smoothstep } from '../engine/noise.ts';
import { clamp } from '../../shared/noise.ts';
import { Tape } from './sound.ts';

type Drawing = Generator<void, Tape>;
const TAU = Math.PI * 2, RATE = 24000;
const bed = (seconds: number, seed: number) => new Tape(seconds, seed, { sides: 2, loop: true, rate: RATE });
const any = (t: Tape) => t.roll() * t.seconds;
/** Slow gusts that come round again exactly when the loop does. */
const gusts = (t: Tape, a: number, b: number) => { const w = TAU / t.seconds; return (s: number) => clamp(0.5 + 0.3 * Math.sin(w * s + a) + 0.2 * Math.sin(3 * w * s + b) + 0.12 * Math.sin(5 * w * s + a * b)); };

/** Longgrass: long stalks leaning on each other, and somewhere up there a lark who has not breathed in for a while. */
function* meadow(): Drawing {
  const t = bed(12, 401), gust = gusts(t, 0.4, 1.9);
  yield* t.rush([{ freq: 2300, q: 0.6, loud: 0.3, flutter: 6, depth: 0.6 }, { freq: 5000, q: 0.6, loud: 0.24, flutter: 9, depth: 0.75 }, { freq: 380, q: 0.8, loud: 0.3, flutter: 0.8, depth: 0.5, mono: true }], (s, b) => (b === 2 ? 0.4 + 0.5 * gust(s) : 0.12 + gust(s - 0.3 * b) ** 2));
  for (const [from, pan, high] of [[1.1, -0.6, 1], [6.4, 0.7, 0.86]] as const) {
    let at = from;
    for (let i = 0; i < 26; i++) { const f = high * t.between(2900, 4700), long = t.between(0.035, 0.085), up = t.between(-0.12, 0.3); t.slide(at, long, (s) => f * (1 + (up * s) / long), (s) => 0.055 * Math.sin((Math.PI * s) / long) * (0.4 + 0.6 * Math.sin((Math.PI * i) / 26)), pan); at += long + t.between(0.012, 0.05); if (i % 9 === 8) yield; }
  }
  return t.level(0.8);
}
/** Sogwood: drips that take their time, two frogs who do not agree, and a bell under the water. */
function* bog(): Drawing {
  const t = bed(14, 409);
  yield* t.rush([{ freq: 120, q: 1.2, loud: 0.34, flutter: 0.6, depth: 0.5, mono: true }, { freq: 900, q: 0.7, loud: 0.05, flutter: 2 }]);
  for (let i = 0; i < 17; i++) { const at = any(t), r = t.between(0.0026, 0.006), pan = t.between(-0.9, 0.9), loud = t.between(0.12, 0.4); for (let e = 0; e < 4; e++) t.bubble(at + e * 0.11, r, loud * 0.4 ** e, 0.12, pan * (e % 2 ? -1 : 1)); yield; }
  for (const [at, f, pan, n] of [[0.9, 148, -0.7, 3], [4.6, 196, 0.6, 2], [7.2, 146, -0.7, 4], [11.1, 197, 0.6, 3]] as const) for (let k = 0; k < n; k++) { const from = at + k * 0.34; for (let p = 0; p < 7; p++) for (const [h, l] of [[1, 0.3], [2.02, 0.22], [3.1, 0.1]] as const) t.ring(from + p * 0.021, f * h * (1 + p * 0.012), l * (0.5 + 0.5 * Math.sin((p / 7) * Math.PI)), 0.014, pan); yield; }
  for (const [at, f, pan] of [[2.6, 440, 0.4], [9.4, 330, -0.5]] as const) for (const [h, l, d] of [[1, 0.055, 1.6], [2.74, 0.022, 0.8], [5.4, 0.009, 0.4]] as const) { t.ring(at, f * h, l, d, pan, 0.02); yield; }
  return t.level(0.75);
}
/** Redleaf: every leaf in the wood is dry, a creek is falling down some steps, and somebody is knocking on a tree. */
function* dryLeaves(): Drawing {
  const t = bed(12, 419), gust = gusts(t, 2.2, 0.5);
  yield* t.rush([{ freq: 3600, q: 0.7, loud: 0.26, flutter: 13, depth: 0.85 }, { freq: 6200, q: 0.8, loud: 0.17, flutter: 17, depth: 0.9 }, { freq: 760, q: 0.8, loud: 0.1, flutter: 5, depth: 0.4 }, { freq: 240, q: 0.9, loud: 0.2, flutter: 0.7, depth: 0.5, mono: true }], (s, b) => (b < 2 ? 0.1 + 1.1 * gust(s - b * 0.2) ** 2 : 0.7));
  for (let i = 0; i < 150; i++) { t.grain(any(t), t.between(2200, 6000), 1.8, 0.2 * t.roll(), t.between(0.001, 0.005), t.between(-0.9, 0.9)); if (i % 40 === 39) yield; }
  for (const [from, pan, f] of [[2.2, 0.7, 930], [2.95, 0.7, 930], [8.3, -0.6, 780]] as const) for (let k = 0; k < 13; k++) { const at = from + k * 0.047 * (1 + k * 0.012), l = 0.26 * Math.sin((Math.PI * (k + 1)) / 14); t.ring(at, f, l, 0.012, pan); t.ring(at, f * 2.3, l * 0.5, 0.006, pan); }
  return t.level(0.8);
}
/** The Old Dam: wind through holes of different sizes, one note each, never quite together. */
function* hollow(): Drawing {
  const t = bed(16, 421), w = TAU / t.seconds;
  yield* t.rush([{ freq: 130, q: 0.9, loud: 0.45, flutter: 0.6, depth: 0.5, mono: true }, { freq: 1500, q: 0.6, loud: 0.05, flutter: 3, depth: 0.7 }, { freq: 146.8, q: 26, loud: 1.7, flutter: 0.5, depth: 0.7 }, { freq: 220, q: 30, loud: 1.5, flutter: 0.4, depth: 0.8 }, { freq: 293.7, q: 32, loud: 1.1, flutter: 0.5, depth: 0.8 }, { freq: 440, q: 36, loud: 0.65, flutter: 0.4, depth: 0.9 }],
    (s, b) => (b < 2 ? 0.8 : Math.max(0, Math.sin(w * (b - 1) * s + b * 1.9)) ** 1.5 + 0.04));
  return t.level(0.75);
}
/** Whitetooth: mostly the absence of everything else. */
function* hush(): Drawing {
  const t = bed(13, 431), gust = gusts(t, 1.1, 2.7);
  yield* t.rush([{ freq: 260, q: 0.8, loud: 0.4, flutter: 0.5, depth: 0.6, mono: true }, { freq: 620, q: 3, loud: 0.3, flutter: 0.4, depth: 0.8 }, { freq: 2900, q: 0.6, loud: 0.07, flutter: 2, depth: 0.7 }, { freq: 7600, q: 0.7, loud: 0.035, flutter: 6, depth: 0.8 }], (s, b) => (b < 2 ? 0.25 + gust(s) : 0.15 + gust(s - 0.4) ** 2));
  for (let i = 0; i < 26; i++) t.ring(any(t), t.between(5200, 9000), 0.012 * t.roll(), 0.05, t.between(-1, 1), 0.004);
  return t.level(0.7);
}
/** The Windy Steps: the pillars hum, a fifth apart, like somebody blowing over very large bottles. */
function* fifths(): Drawing {
  const t = bed(15, 433), w = TAU / t.seconds, gust = gusts(t, 0.2, 1.3);
  yield* t.rush([{ freq: 180, q: 0.7, loud: 0.5, flutter: 1, depth: 0.5, mono: true }, { freq: 1900, q: 0.6, loud: 0.12, flutter: 5, depth: 0.7 }, { freq: 110, q: 24, loud: 2, flutter: 0.4, depth: 0.5, mono: true }, { freq: 165, q: 28, loud: 1.7, flutter: 0.4, depth: 0.6 }, { freq: 247.5, q: 32, loud: 1.2, flutter: 0.5, depth: 0.7 }, { freq: 371.3, q: 36, loud: 0.7, flutter: 0.5, depth: 0.8 }],
    (s, b) => (b < 2 ? 0.3 + gust(s) : 0.25 + 0.75 * Math.max(0, Math.sin(w * (b % 3 + 1) * s + b * 2.4))));
  return t.level(0.75);
}
/** The Drop: one long low note with a whole river in it. */
function* brink(): Drawing {
  const t = bed(11, 439);
  yield* t.rush([{ freq: 46, q: 1.6, loud: 1.4, flutter: 0.8, depth: 0.25, mono: true }, { freq: 88, q: 1.2, loud: 1, flutter: 1.4, depth: 0.3, mono: true }, { freq: 190, q: 0.8, loud: 0.5, flutter: 3, depth: 0.3 }, { freq: 520, q: 0.7, loud: 0.2, flutter: 5, depth: 0.4 }, { freq: 1700, q: 0.6, loud: 0.06, flutter: 7, depth: 0.5 }]);
  return t.level(0.8);
}
/** A wet belly over ground, fast: a hiss with grit in it. */
function* belly(): Drawing {
  const t = bed(5, 443);
  yield* t.rush([{ freq: 210, q: 0.8, loud: 0.6, flutter: 9, depth: 0.55, mono: true }, { freq: 900, q: 0.6, loud: 0.45, flutter: 14, depth: 0.5 }, { freq: 2700, q: 0.5, loud: 0.42, flutter: 19, depth: 0.55 }, { freq: 6000, q: 0.5, loud: 0.26, flutter: 23, depth: 0.6 }]);
  for (let i = 0; i < 90; i++) t.grain(any(t), t.between(700, 3000), 1.2, 0.5 * t.roll(), t.between(0.002, 0.008), t.between(-0.6, 0.6));
  return t.level(0.85);
}
/** A leaf that is holding up more than it should: it flaps at its edges and the air hums past the stem. */
function* flutter(): Drawing {
  const t = bed(6, 449), beats = Math.round(t.seconds * 8.5);
  yield* t.rush([{ freq: 320, q: 0.8, loud: 0.5, flutter: 1.2, depth: 0.4, mono: true }, { freq: 1100, q: 1, loud: 0.35, flutter: 1.5, depth: 0.5 }, { freq: 3400, q: 0.7, loud: 0.14, flutter: 11, depth: 0.7 }]);
  for (let i = 0; i < beats; i++) { const at = ((i + t.between(-0.18, 0.18) + 1) / beats) * t.seconds % t.seconds, l = t.between(0.15, 0.55); t.grain(at, t.between(380, 640), 1, l, 0.013, t.between(-0.5, 0.5)); t.grain(at + 0.012, 2600, 0.9, l * 0.4, 0.006, t.between(-0.5, 0.5)); }
  return t.level(0.8);
}

/** A young tree that has been thinking about it: the crack of it straightening, a low string, and all its leaves at once. */
function* twang(take: number): Drawing {
  const t = new Tape(2.2, 461 + take, { sides: 2 }), f = [73.4, 65.4][take % 2]!;
  t.slide(0, 1.5, (s) => f * (1 + 0.9 * Math.exp(-s / 0.03)) * (1 + 0.035 * Math.sin(TAU * 7.4 * s) * Math.exp(-s / 0.5)), (s) => 0.9 * Math.exp(-s / 0.34));
  t.slide(0, 1.2, (s) => 2.02 * f * (1 + 0.5 * Math.exp(-s / 0.02)) * (1 + 0.035 * Math.sin(TAU * 7.4 * s) * Math.exp(-s / 0.5)), (s) => 0.5 * Math.exp(-s / 0.2));
  for (const [h, l, d] of [[3.1, 0.3, 0.12], [4.6, 0.24, 0.07], [7.3, 0.16, 0.04]] as const) t.ring(0.002, f * h, l, d);
  t.grain(0, 1500, 0.7, 1.3, 0.006); t.drive(1.5); yield;
  yield* t.rush([{ freq: 2500, q: 0.7, loud: 0.55, flutter: 14, depth: 0.8 }, { freq: 5000, q: 0.8, loud: 0.4, flutter: 18, depth: 0.9 }], (s) => smoothstep(0, 0.05, s) * Math.exp(-s / 0.32) * (0.55 + 0.45 * Math.cos(TAU * 2.1 * s)));
  t.gust(0.02, 0.7, 900, 0.9, 0.2);
  return t.level();
}
/** Snapped open against the wind: cloth first, then the jerk. */
function* pop(take: number): Drawing {
  const t = new Tape(0.6, 471 + take);
  t.grain(0, 700, 0.6, 1.3, 0.011); t.grain(0.004, 2600, 0.7, 0.8, 0.007); t.slide(0.006, 0.25, (s) => 74 + 120 * Math.exp(-s / 0.018), (s) => 0.8 * Math.exp(-s / 0.055));
  yield* t.rush([{ freq: 1700, q: 0.7, loud: 0.3, flutter: 30, depth: 0.8 }], (s) => smoothstep(0.02, 0.06, s) * Math.exp(-s / 0.12));
  return t.level();
}
/** Head first into a heap of dry leaves. */
function* rustle(take: number): Drawing {
  const t = new Tape(1.6, 479 + take, { sides: 2 });
  t.slide(0, 0.3, (s) => 62 + 70 * Math.exp(-s / 0.02), (s) => 0.7 * Math.exp(-s / 0.08));
  for (let i = 0; i < 230; i++) { const at = 1.3 * t.roll() ** 2.2; t.grain(at, t.between(1500, 6500), 1.3, 0.8 * t.roll() * (1 - at / 1.5), t.between(0.001, 0.006), t.between(-0.9, 0.9)); if (i % 60 === 59) yield; }
  yield* t.rush([{ freq: 3200, q: 0.6, loud: 0.5, flutter: 20, depth: 0.8 }], (s) => smoothstep(0, 0.02, s) * Math.exp(-s / 0.22));
  return t.level();
}
/** Snow under a paw: it squeaks. */
function* snowStep(take: number): Drawing {
  const t = new Tape(0.2, 487 + take);
  t.grain(0, 300, 0.7, 0.9, 0.016, 0, 'low');
  for (let i = 0; i < 34; i++) t.grain(0.008 + 0.1 * (i / 34) + 0.004 * t.roll(), t.between(1500, 3000) * (1 + i / 60), 2.4, 0.5 * t.roll(), 0.0024);
  yield;
  return t.level();
}
/** The cloud takes somebody up: air, and four voices that have done this before. */
function* carried(): Drawing {
  const t = new Tape(6.5, 491, { sides: 2 });
  yield* t.rush([{ freq: 500, q: 0.6, loud: 0.3, flutter: 0.8, depth: 0.4 }, { freq: 2200, q: 0.5, loud: 0.14, flutter: 1.4, depth: 0.5 }], (s) => smoothstep(0, 1.2, s) * smoothstep(6.4, 3.2, s));
  for (const [f, at, pan] of [[146.8, 0.1, -0.4], [220, 0.6, 0.4], [293.7, 1.2, -0.2], [370, 1.9, 0.5], [587.3, 2.9, 0]] as const) { for (const [h, l] of [[1, 0.2], [2, 0.07], [3, 0.03]] as const) t.slide(at, 6.4 - at, (s) => f * h * (1 + 0.004 * Math.sin(TAU * 4.6 * s + h)), (s) => l * smoothstep(0, 1.1, s) * smoothstep(6.2 - at, 2.4, s), pan); yield; }
  return t.level(0.8);
}

const one = (draw: () => Drawing) => ({ takes: 1, draw });
export const VALLEY_BEDS = ['meadow', 'bog', 'leaves', 'hollow', 'hush', 'fifths', 'brink', 'belly', 'flutter'] as const;
export type ValleyBed = (typeof VALLEY_BEDS)[number];
export const VALLEY_BOOK: Record<string, { takes: number; draw(take: number): Drawing }> = {
  'valley belly': one(belly), 'valley flutter': one(flutter), 'valley meadow': one(meadow),
  'step snow': { takes: 4, draw: snowStep }, 'leaf pop': { takes: 2, draw: pop }, twang: { takes: 2, draw: twang }, rustle: { takes: 2, draw: rustle }, carried: one(carried),
  'valley leaves': one(dryLeaves), 'valley bog': one(bog), 'valley hollow': one(hollow), 'valley hush': one(hush), 'valley fifths': one(fifths), 'valley brink': one(brink),
};
