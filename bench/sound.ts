// A listening room with no loudspeaker. It plays scenes into a buffer, measures them and draws what they look like.
// tools/hear.ts opens this page; nothing here ever reaches the sound card unless a person presses a button.
import { BOOK, closingShape, hz, make, Sound } from '../src/play/sound.ts';
import { slotAt, slotBeat, SLOTS, msOf, POND, type Stump } from '../shared/pond.ts';
import { BELL, RIDE_LENGTH, rideAt, type P3 } from '../shared/plan.ts';
import { SCALE } from '../shared/log.ts';
import { rng } from '../src/engine/noise.ts';

export const RATE = 48000;
type Cue = (at: number, act: () => void) => void;
export interface Scene { seconds: number; play(s: Sound, cue: Cue): void }

const FRONT: P3 = [0, 0, -4], beat = msOf(1) / 1000;
const stump = (s: Stump): P3 => [0, POND.water, s === 'A' ? POND.f : -POND.f];
const rim = (slot: number): P3 => { const { x, z } = slotAt(slot); return [x, POND.rim, z]; };
/** A rim somebody might really have chewed: seven notes out, the same seven facing them two octaves apart at most. */
const TUNE = [62, 66, 69, 71, 69, 66, 64, 50, 57, 62, 59, 57, 54, 52];

/** One crossing of the pond, exactly as the game books it: everything a beat or more ahead. */
function cross(s: Sound, cue: Cue, t: number, from: Stump, q: number, throwsPlonk: boolean): void {
  const to = stump(from === 'A' ? 'B' : 'A');
  cue(t, () => {
    for (let slot = 0; slot < SLOTS; slot++) s.log(TUNE[slot], rim(slot), q, slotBeat(slot, from) * beat);
    if (throwsPlonk) s.bell([BELL.x, BELL.lip, BELL.z], q, 8 * beat + 0.62);
  });
  cue(t + 4 * beat, () => s.closing(to, 4 * beat));
  cue(t + 8 * beat, () => { s.whomp(to, q); s.voice(to, throwsPlonk ? 'huh' : 'yelp'); });
  cue(t + 8 * beat + 1.9, () => s.splash(to, 0.8));
}

export const SCENES: Record<string, Scene> = {
  ...Object.fromEntries(['roar', 'chord'].map((name) => [name, { seconds: name === 'roar' ? 4.5 : 10, play: (s: Sound) => (name === 'roar' ? s.roar() : s.chord(1)) }])),
  log: { seconds: 4, play: (s) => s.log(62, FRONT, 1) },
  'log soft': { seconds: 4, play: (s) => s.log(62, FRONT, 0.25) },
  'log low': { seconds: 5, play: (s) => s.log(38, FRONT, 1) },
  'log high': { seconds: 2, play: (s) => s.log(81, FRONT, 1) },
  'log chord': { seconds: 5, play: (s) => [50, 57, 62, 66, 69].forEach((m) => s.log(m, FRONT, 0.8)) },
  bell: { seconds: 9, play: (s) => s.bell(FRONT, 1) },
  closing: { seconds: 3.4, play: (s) => s.closing(FRONT, 2.4) },
  whomp: { seconds: 3, play: (s) => s.whomp(FRONT, 1) },
  'slap water': { seconds: 1.4, play: (s) => s.slap(FRONT, 1, 'water') },
  'slap wood': { seconds: 1.2, play: (s) => s.slap(FRONT, 1, 'wood') },
  'slap ground': { seconds: 1.2, play: (s) => s.slap(FRONT, 1, 'ground') },
  'splash 1': { seconds: 3.2, play: (s) => s.splash(FRONT, 1) },
  'splash 0.5': { seconds: 2.2, play: (s) => s.splash(FRONT, 0.5) },
  'splash 0.1': { seconds: 1.2, play: (s) => s.splash(FRONT, 0.1) },
  chew: { seconds: 3, play: (s, cue) => { for (let i = 0; i < 110; i++) cue(i / 60, () => s.chew(50 + 6 * Math.sin(i / 30), 0.5 + 0.4 * Math.sin(i / 7))); } },
  thunk: { seconds: 1.5, play: (s) => s.thunk(FRONT, 1) },
  creak: { seconds: 2, play: (s) => s.creak(FRONT, 0.8) },
  frog: { seconds: 1.2, play: (s) => s.frog(FRONT) },
  steps: { seconds: 5, play: (s, cue) => (['wood', 'grass', 'stone', 'water'] as const).forEach((on, i) => { for (let k = 0; k < 4; k++) cue(i * 1.2 + k * 0.26, () => s.step(FRONT, on, 3)); }) },
  ...Object.fromEntries((['effort', 'yelp', 'happy', 'huh', 'sneeze', 'hello'] as const).map((mood) => [`voice ${mood}`, { seconds: 1.8, play: (s: Sound) => s.voice(FRONT, mood) }])),
  ...Object.fromEntries((['chirp', 'think', 'glad', 'hello', 'bye'] as const).map((mood) => [`companion ${mood}`, { seconds: 2, play: (s: Sound) => s.companion(FRONT, mood) }])),
  ui: { seconds: 5, play: (s, cue) => (['tap', 'open', 'close', 'yes', 'ghost'] as const).forEach((kind, i) => cue(i * 0.9, () => s.ui(kind))) },
  ...Object.fromEntries((['water', 'falls', 'night', 'wind', 'ride', 'under', 'tunnel'] as const).map((name) => [`bed ${name}`, { seconds: 12, play: (s: Sound) => s.beds({ [name]: 1 }) }])),

  rally: {
    seconds: 32,
    play: (s, cue) => {
      s.listen([0, 3.3, 12.5], [0, -0.1, -1]);
      s.beds({ water: 0.6, falls: 0.5, night: 0.6, wind: 0.3 });
      let q = 1;
      for (let i = 0; i < 5; i++) {
        const t = 0.5 + i * 8 * beat, from = i % 2 ? 'B' : 'A';
        cue(t, () => { s.slap(stump(from), 1, 'water'); s.splash(stump(from), 0.4); });
        cross(s, cue, t, from, q, i % 2 === 0);
        // A second wave chasing the first.
        if (i > 1) cross(s, cue, t + 2 * beat, i % 2 ? 'A' : 'B', q * 0.6, false);
        q = Math.min(2.4, q * 0.68 + 1);
      }
    },
  },

  arrival: {
    seconds: 46,
    play: (s, cue) => {
      const gate = 3.4, speed = 8, lip = gate + RIDE_LENGTH / speed, flop = lip + 1.7;
      s.listen([-1.7, 16, -36], [0, 0, 1]);
      s.beds({ tunnel: 1, night: 0.1 });
      cue(0.7, () => s.creak([-1.7, 15, -38], 0.8));
      cue(1.9, () => { s.creak([-1.2, 15, -38], 1); s.voice([-1.7, 15, -38], 'effort'); });
      cue(gate, () => s.roar());
      for (let t = 0; t < lip - gate; t += 0.05) {
        const on = rideAt(t * speed), inside = Math.max(0, Math.min(1, (22 - t * speed) / 5));
        cue(gate + t, () => {
          s.listen([on.at[0], on.at[1] + 1.2, on.at[2]], on.dir);
          s.beds({ tunnel: inside, ride: Math.min(1, 0.45 + t * 0.4), wind: 0.55 * (1 - inside), falls: 0.45 * (1 - inside), night: 0.5 * (1 - inside), water: 0.3 * (1 - inside) });
        });
      }
      cue(lip, () => { s.beds({ ride: 0, wind: 0.8 }); s.voice(rideAt(999).at, 'yelp'); });
      cue(flop - 0.15, () => s.listen([0.8, 2.6, 10.5], [0, -0.2, -1]));
      cue(flop, () => { s.splash([1.15, 0.7, 5.4], 1); s.slap([1.15, 0.7, 5.4], 1, 'water'); s.beds({ under: 1, wind: 0.2 }); });
      cue(flop + 0.85, () => { s.listen([0.6, 3.2, 12.5], [0, 0, -1]); s.beds({ under: 0, water: 0.6, falls: 0.5, night: 0.6, wind: 0.3 }); s.splash([1.1, 0.7, 5.4], 0.2); });
      cross(s, cue, flop, 'A', 1, true);
      cross(s, cue, flop + 8 * beat, 'B', 0.65, false);
      cue(flop + 16 * beat + 3, () => s.voice([0.4, 1, 7], 'happy'));
      cue(flop + 16 * beat + 6, () => s.companion([1.4, 2, 9], 'hello'));
    },
  },

  evening: { seconds: 60, play: (s, cue) => { s.listen([2, 2, 16], [-0.3, 0, -1]); s.beds({ water: 0.45, falls: 0.35, night: 0.8, wind: 0.35 }); for (let t = 0; t < 60; t += 0.1) cue(t, () => s.listen([2, 2, 16], [-0.3, 0, -1])); } },
};

export interface Take { out: AudioBuffer; /** Before the limiter. */ raw: [Float32Array, Float32Array] }

/** Play a scene into memory, frame by frame, with the same dice every time. */
export async function render(scene: Scene, seed = 7, rate = RATE): Promise<Take> {
  const frames = Math.ceil(scene.seconds * rate), ctx = new OfflineAudioContext(4, frames, rate), fair = Math.random;
  Math.random = rng(seed);
  ctx.destination.channelInterpretation = 'discrete';
  const sound = new Sound(() => ctx as unknown as AudioContext);
  sound.listen([0, 0, 0], [0, 0, -1]);
  sound.wake();
  // Two spare channels carry the mix as it was before the limiter touched it.
  const { mix } = (sound as unknown as { desk: { mix: GainNode } }).desk, split = ctx.createChannelSplitter(2), join = ctx.createChannelMerger(4);
  mix.connect(split);
  split.connect(join, 0, 2);
  split.connect(join, 1, 3);
  join.connect(ctx.destination);
  const cues = new Map<number, (() => void)[]>();
  scene.play(sound, (at, act) => { const slot = Math.round((at * rate) / 128); if (at <= 0) act(); else cues.set(slot, [...(cues.get(slot) ?? []), act]); });
  for (const [slot, acts] of cues) if (slot * 128 < frames) ctx.suspend((slot * 128) / rate).then(() => { for (const act of acts) act(); void ctx.resume(); });
  const all = await ctx.startRendering();
  Math.random = fair;
  const out = new AudioBuffer({ length: frames, numberOfChannels: 2, sampleRate: rate });
  out.copyToChannel(all.getChannelData(0), 0);
  out.copyToChannel(all.getChannelData(1), 1);
  return { out, raw: [all.getChannelData(2), all.getChannelData(3)] };
}

// ---- measuring

export const db = (x: number): number => 20 * Math.log10(Math.max(1e-7, x));
const SIZE = 2048;
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}
/** Power at each frequency around sample `at`. A full-scale sine reads 1. */
export function spectrum(x: Float32Array, at: number, size = SIZE): Float64Array {
  const re = new Float64Array(size), im = new Float64Array(size), out = new Float64Array(size / 2);
  for (let i = 0; i < size; i++) re[i] = (x[at - size / 2 + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  fft(re, im);
  for (let i = 0; i < size / 2; i++) out[i] = (re[i] ** 2 + im[i] ** 2) / (size / 4) ** 2;
  return out;
}
/** How loud a frequency seems to a person, as a power factor (the A curve). */
const heard = (f: number) => { const q = f * f, a = (12194 ** 2 * q * q) / ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2)); return (a * 1.2589) ** 2; };

export interface Reading { peak: number; raw: number; rms: number; loudest: number; lasts: number; clipped: number; centroid: number[]; width: number; lowShare: number }
export function measure({ out, raw }: Take): Reading {
  const l = out.getChannelData(0), r = out.getChannelData(1), n = l.length, both = l.map((v, i) => (v + r[i]) / 2);
  let peak = 0, rawPeak = 0, sum = 0, clipped = 0, last = 0, mid = 0, side = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(Math.abs(l[i]), Math.abs(r[i]));
    peak = Math.max(peak, a);
    rawPeak = Math.max(rawPeak, Math.abs(raw[0][i]), Math.abs(raw[1][i]));
    if (a > 0.999) clipped++;
    sum += (l[i] ** 2 + r[i] ** 2) / 2;
    mid += (l[i] + r[i]) ** 2; side += (l[i] - r[i]) ** 2;
  }
  for (let i = 0; i < n; i++) if (Math.max(Math.abs(l[i]), Math.abs(r[i])) > peak * 0.001) last = i;
  let loudest = 0, low = 0, total = 0;
  const centroid: number[] = [], slices = 10;
  for (let at = SIZE / 2; at < n; at += SIZE / 2) {
    let a = 0;
    for (const ear of [l, r]) spectrum(ear, at).forEach((p, i) => { const f = (i * RATE) / SIZE; a += (p * heard(f)) / 2; total += p; if (f < 200) low += p; });
    loudest = Math.max(loudest, a);
  }
  for (let s = 0; s < slices; s++) {
    let top = 0, all = 0;
    for (let k = 0; k < 4; k++) spectrum(both, Math.round(((s + (k + 0.5) / 4) / slices) * last)).forEach((p, i) => { top += p * i; all += p; });
    centroid.push(Math.round(((top / (all || 1)) * RATE) / SIZE));
  }
  return { peak: db(peak), raw: db(rawPeak), rms: db(Math.sqrt(sum / n)), loudest: db(Math.sqrt(loudest / 1.5)), lasts: last / RATE, clipped, centroid, width: Math.sqrt(side / (mid || 1)), lowShare: low / (total || 1) };
}
/** The strongest pitch near `about`, in Hz, to well under a cent. */
export function pitchNear(x: Float32Array, about: number, rate = RATE): number {
  const n = Math.min(x.length, Math.round(rate * 1.2));
  const strength = (f: number) => {
    const w = (2 * Math.PI * f) / rate, c = Math.cos(w), s = Math.sin(w);
    let re = 0, im = 0, cr = 1, ci = 0;
    for (let i = 0; i < n; i++) { const v = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)); re += v * cr; im += v * ci; [cr, ci] = [cr * c - ci * s, cr * s + ci * c]; }
    return re * re + im * im;
  };
  let lo = about * 2 ** (-40 / 1200), hi = about * 2 ** (40 / 1200);
  for (let i = 0; i < 34; i++) { const a = lo + (hi - lo) * 0.382, b = lo + (hi - lo) * 0.618; if (strength(a) > strength(b)) hi = b; else lo = a; }
  return (lo + hi) / 2;
}

// ---- drawing

const HEAT = [[8, 6, 22], [44, 20, 88], [124, 34, 110], [206, 68, 72], [248, 148, 50], [252, 240, 170]];
const heat = (v: number) => { const p = Math.min(0.9999, Math.max(0, v)) * (HEAT.length - 1), i = Math.floor(p); return HEAT[i].map((c, k) => c + (HEAT[i + 1][k] - c) * (p - i)); };
const LOW = 35, HIGH = 16000, FLOOR = -92, TOP = -12;

/** One panel: the outline on top, then pitch against time, with quiet dark and loud bright. */
function panel(g: CanvasRenderingContext2D, take: Take, title: string, x: number, y: number, w: number, h: number): void {
  const l = take.out.getChannelData(0), r = take.out.getChannelData(1), n = l.length, both = l.map((v, i) => (v + r[i]) / 2), strip = 46, reading = measure(take);
  g.fillStyle = '#fff'; g.font = '13px sans-serif';
  g.fillText(`${title}   ${take.out.duration.toFixed(1)} s   peak ${reading.peak.toFixed(1)}   loudest ${reading.loudest.toFixed(1)} dBA`, x, y + 12);
  y += 18; h -= 18;
  g.fillStyle = '#15131f'; g.fillRect(x, y, w, strip);
  g.fillStyle = '#f0b45c';
  for (let i = 0; i < w; i++) {
    let hi = 0, lo = 0;
    for (let k = Math.floor((i / w) * n); k < ((i + 1) / w) * n; k++) { hi = Math.max(hi, l[k], r[k]); lo = Math.min(lo, l[k], r[k]); }
    g.fillRect(x + i, y + strip / 2 - (hi * strip) / 2, 1, Math.max(1, ((hi - lo) * strip) / 2));
  }
  const top = y + strip + 2, tall = h - strip - 2, image = g.createImageData(w, tall);
  for (let i = 0; i < w; i++) {
    const at = Math.round(((i + 0.5) / w) * n), fine = spectrum(both, at), deep = spectrum(both, at, 8192);
    for (let j = 0; j < tall; j++) {
      const f = HIGH * (LOW / HIGH) ** (j / tall), level = (from: Float64Array) => { const bin = (f * 2 * from.length) / RATE, a = Math.floor(bin); return 10 * Math.log10(from[a] + ((from[a + 1] ?? 0) - from[a]) * (bin - a) + 1e-12); };
      // Long windows for low notes, short ones for quick high things, blended in between.
      const high = Math.min(1, Math.max(0, Math.log2(f / 450) / 1.4)), shown = high * level(fine) + (1 - high) * level(deep);
      image.data.set([...heat((shown - FLOOR) / (TOP - FLOOR)), 255], (j * w + i) * 4);
    }
  }
  g.putImageData(image, x, top);
  g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '10px sans-serif';
  for (const f of [100, 300, 1000, 3000, 10000]) { const j = top + (tall * Math.log(HIGH / f)) / Math.log(HIGH / LOW); g.fillRect(x, j, 5, 1); g.fillText(f < 1000 ? `${f}` : `${f / 1000}k`, x + 7, j + 3); }
  const every = [0.1, 0.25, 0.5, 1, 2, 5, 10].find((s) => take.out.duration / s < 13) ?? 10;
  for (let t = every; t < take.out.duration; t += every) { const i = x + (t / take.out.duration) * w; g.fillRect(i, top + tall - 5, 1, 5); g.fillText(t.toFixed(every < 1 ? 2 : 0), i + 2, top + tall - 2); }
}
export function draw(takes: [title: string, take: Take][], columns: number, w: number, h: number): string {
  const canvas = document.createElement('canvas'), gap = 14, rows = Math.ceil(takes.length / columns);
  canvas.width = columns * (w + gap) + gap; canvas.height = rows * (h + gap) + gap;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#07060c'; g.fillRect(0, 0, canvas.width, canvas.height);
  takes.forEach(([title, take], i) => panel(g, take, title, gap + (i % columns) * (w + gap), gap + Math.floor(i / columns) * (h + gap), w, h));
  return canvas.toDataURL('image/png').split(',')[1];
}
export function wav({ out }: Take): string {
  const l = out.getChannelData(0), r = out.getChannelData(1), bytes = new DataView(new ArrayBuffer(44 + l.length * 4)), text = (at: number, s: string) => [...s].forEach((c, i) => bytes.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); bytes.setUint32(4, 36 + l.length * 4, true); text(8, 'WAVEfmt '); bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, 2, true);
  bytes.setUint32(24, RATE, true); bytes.setUint32(28, RATE * 4, true); bytes.setUint16(32, 4, true); bytes.setUint16(34, 16, true); text(36, 'data'); bytes.setUint32(40, l.length * 4, true);
  for (let i = 0; i < l.length; i++) { bytes.setInt16(44 + i * 4, l[i] * 32767, true); bytes.setInt16(46 + i * 4, r[i] * 32767, true); }
  const raw = new Uint8Array(bytes.buffer);
  let s = '';
  for (let i = 0; i < raw.length; i += 32768) s += String.fromCharCode(...raw.subarray(i, i + 32768));
  return btoa(s);
}

/** A board of buttons for a person with ears. It makes no sound until one is pressed. */
function board(): void {
  const sound = new Sound(), holder = document.createElement('main');
  let timers: ReturnType<typeof setTimeout>[] = [];
  document.body.style.cssText = 'margin:0;padding:24px;height:auto;overflow:auto;background:#1b1a2b;color:#f2e2be;font:16px system-ui';
  holder.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;max-width:1000px';
  for (const [name, scene] of [['stop', { seconds: 0, play: () => {} }], ...Object.entries(SCENES).reverse()] as [string, Scene][]) {
    const button = document.createElement('button');
    button.textContent = scene.seconds > 20 ? `${name} (${scene.seconds} s)` : name;
    button.style.cssText = 'min-height:48px;padding:0 18px;border:0;border-radius:14px;font:inherit;background:#f6c983;color:#3a2413';
    button.onclick = () => {
      timers.forEach(clearTimeout);
      sound.wake();
      sound.beds({ water: 0, falls: 0, night: 0, wind: 0, ride: 0, under: 0, tunnel: 0 });
      sound.listen([0, 0, 0], [0, 0, -1]);
      timers = [];
      scene.play(sound, (at, act) => { timers.push(setTimeout(act, at * 1000)); });
    };
    holder.append(button);
  }
  document.getElementById('c')?.replaceWith(holder);
  Object.assign(window, { bench: { ready: true, views: { board: 0 }, go: () => {}, stats: () => ({ sounds: Object.keys(BOOK).length }) } });
}
if (document.getElementById('c')) board();

const lab = { Sound, SCENES, SCALE, BOOK, make, render, measure, pitchNear, spectrum, draw, wav, closingShape, hz, db, RATE };
export type Lab = typeof lab;
Object.assign(window, { lab });
