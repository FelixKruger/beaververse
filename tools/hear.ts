// Look at every sound without making one. Renders each scene to memory in a muted, headless Chrome, checks the numbers
// and draws spectrograms and WAV files.
//   node tools/hear.ts [--only "log,bell"] [--out artifacts/sound] [--q low] [--quick]
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Lab, Reading } from '../bench/sound.ts';

const root = resolve(import.meta.dirname, '..'), args = process.argv.slice(2);
const opt = (name: string, fallback: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? (args[i + 1] ?? fallback) : fallback; };
const out = resolve(root, opt('out', 'artifacts/sound')), only = opt('only', '').split(',').filter(Boolean);
mkdirSync(out, { recursive: true });

const made = await build({ entryPoints: [join(root, 'bench/sound.ts')], bundle: true, write: false, format: 'iife', target: 'es2022', logLevel: 'warning' });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const wrong: string[] = [];
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok   ' : 'WRONG'} ${what}`); if (!ok) wrong.push(what); };
declare const lab: Lab;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => check(false, `page error: ${e.stack ?? e}`));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`); });
  // The address is made up and never leaves this machine; it only carries the quality setting.
  await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>hear</title>' }));
  await page.goto(`http://hear.localhost/?q=${opt('q', 'high')}`);
  await page.addScriptTag({ content: made.outputFiles[0].text });

  const names = await page.evaluate(() => Object.keys(lab.SCENES)), long = new Set(['rally', 'arrival', 'evening']);
  const wanted = only.length ? names.filter((n) => only.some((o) => n.startsWith(o))) : names;
  const read: Record<string, Reading> = {};
  const line = (name: string, r: Reading) => `${name.padEnd(18)} peak ${r.peak.toFixed(1).padStart(6)}  before limiter ${r.raw.toFixed(1).padStart(6)}  rms ${r.rms.toFixed(1).padStart(6)}  loudest ${r.loudest.toFixed(1).padStart(6)} dBA  lasts ${r.lasts.toFixed(2).padStart(5)} s  width ${r.width.toFixed(2)}  below 200 Hz ${(r.lowShare * 100).toFixed(0).padStart(3)}%  centre ${r.centroid.join(' ')}`;

  const sheets: [file: string, names: string[], columns: number, w: number, h: number][] = [
    ['logs', ['log', 'log soft', 'log low', 'log high', 'log chord', 'bell', 'chord', 'thunk'], 4, 460, 380],
    ['water', ['roar', 'closing', 'whomp', 'splash 1', 'splash 0.5', 'splash 0.1', 'slap water', 'slap wood', 'slap ground'], 3, 600, 380],
    ['wood', ['chew', 'creak', 'steps', 'frog', 'ui'], 3, 600, 380],
    ['voices', ['voice effort', 'voice yelp', 'voice happy', 'voice huh', 'voice sneeze', 'voice hello', ...['chirp', 'think', 'glad', 'hello', 'bye'].map((m) => `companion ${m}`)], 4, 460, 380],
    ['beds', ['water', 'falls', 'night', 'wind', 'ride', 'under', 'tunnel'].map((b) => `bed ${b}`), 3, 600, 380],
    ['rally', ['rally'], 1, 1800, 620], ['arrival', ['arrival'], 1, 1800, 620], ['evening', ['evening'], 1, 1800, 620],
  ];
  for (const [file, all, columns, w, h] of sheets) {
    const these = all.filter((n) => wanted.includes(n));
    if (!these.length) continue;
    const { readings, picture, wavs } = await page.evaluate(async ({ these, columns, w, h, keep }) => {
      const takes: [string, Awaited<ReturnType<Lab['render']>>][] = [];
      for (const name of these) takes.push([name, await lab.render(lab.SCENES[name])]);
      return { readings: takes.map(([, t]) => lab.measure(t)), picture: lab.draw(takes, columns, w, h), wavs: takes.map(([name, t]) => [name, keep ? lab.wav(t) : ''] as const) };
    }, { these, columns: Math.min(columns, these.length), w, h, keep: !args.includes('--quick') });
    these.forEach((name, i) => { read[name] = readings[i]; console.log(line(name, readings[i])); });
    writeFileSync(join(out, `${file}.png`), Buffer.from(picture, 'base64'));
    for (const [name, data] of wavs) if (data) writeFileSync(join(out, `${name.replaceAll(' ', '-')}.wav`), Buffer.from(data, 'base64'));
  }

  console.log('');
  for (const [name, r] of Object.entries(read)) {
    if (r.peak > -1 || r.clipped) check(false, `${name} stays under -1 dBFS (${r.peak.toFixed(2)})`);
    if (!long.has(name) && r.peak < -50) check(false, `${name} can be heard (${r.peak.toFixed(1)})`);
  }
  if (read.rally) check(read.rally.peak < -1 && read.rally.clipped === 0, `a full rally peaks at ${read.rally.peak.toFixed(2)} dBFS, ${read.rally.raw.toFixed(2)} before the limiter`);
  // With --only, the checks on the whole set are left out.
  if (!only.length) {
    const exact = await page.evaluate(async () => {
      const { render, SCALE, hz, pitchNear, RATE } = lab, cents: [number, number][] = [];
      for (const midi of SCALE) {
        const { out } = await render({ seconds: 1.4, play: (s) => s.log(midi, [0, 0, -4], 1) }, midi);
        cents.push([midi, 1200 * Math.log2(pitchNear(out.getChannelData(0), hz(midi)) / hz(midi))]);
      }
      // The same log booked for now and for 3.25 s ahead has to be the same samples, exactly that far apart.
      const now = await render({ seconds: 5, play: (s) => s.log(62, [0, 0, -4], 1) }), ahead = await render({ seconds: 5, play: (s) => s.log(62, [0, 0, -4], 1, 3.25) });
      const a = now.raw[0], b = ahead.raw[0], shift = 3.25 * RATE;
      let worst = 0, early = 0;
      for (let i = 0; i < 48000; i++) worst = Math.max(worst, Math.abs(a[i] - b[i + shift]));
      for (let i = 0; i < shift; i++) early = Math.max(early, Math.abs(b[i]));
      // A closing ring, in slices: louder and higher all the way, then gone.
      const seconds = 2.4, ring = (await render({ seconds: 3, play: (s) => s.closing([0, 0, -4], seconds) })).raw[0], slices: { loud: number; centre: number }[] = [];
      for (let i = 0; i < 9; i++) {
        const from = Math.round((i / 8) * seconds * RATE) + (i === 8 ? Math.round(0.03 * RATE) : 0), to = i === 8 ? from + 2400 : Math.round(((i + 1) / 8) * seconds * RATE);
        let sum = 0, top = 0, all = 0;
        for (let k = from; k < to; k++) sum += ring[k] ** 2;
        for (let k = from + 1024; k < to; k += 1024) lab.spectrum(ring, k).forEach((p, j) => { top += p * j; all += p; });
        slices.push({ loud: lab.db(Math.sqrt(sum / (to - from))), centre: ((top / (all || 1)) * RATE) / 2048 });
      }
      let peakAt = 0, best = 0;
      for (let i = 0; i < ring.length - 1920; i += 96) { let sum = 0; for (let k = i; k < i + 1920; k++) sum += ring[k] ** 2; if (sum > best) { best = sum; peakAt = i + 1920; } }
      const crowd = lab.measure(await render({ seconds: 4, play: (s) => { for (let i = 0; i < 120; i++) s.log(SCALE[i % SCALE.length], [0, 0, -4], 2.4, 0.2); s.bell([0, 0, -4], 2.4); s.whomp([0, 0, -4], 2.4); s.roar(); } }));
      const still = lab.measure(await render({ seconds: 1, play: () => {} }));
      const quiet = await render({ seconds: 1, play: (s) => { s.slap([0, 0, -4], 0.2, 'water'); s.beds({ water: 0.3 }); } });
      let after = 0, before = 0;
      for (let i = 24000; i < 48000; i++) { after += quiet.out.getChannelData(0)[i] ** 2; before += quiet.raw[0][i] ** 2; }
      const through = 10 * Math.log10(after / before);
      // Left is left: one log to the west of someone facing north, one to the east, then the same after turning round.
      const lean = async (x: number, facing: number) => { const { out } = await render({ seconds: 1, play: (s) => { s.listen([0, 0, 0], [0, 0, facing]); s.log(62, [x, 0, 0], 1); } }); let l = 0, r = 0; out.getChannelData(0).forEach((v, i) => { l += v * v; r += out.getChannelData(1)[i] ** 2; }); return 10 * Math.log10(r / l); };
      const sides = [await lean(-6, -1), await lean(6, -1), await lean(6, 1)];
      const far = [];
      for (const d of [2, 5, 10, 20, 40, 80]) far.push([d, lab.measure(await render({ seconds: 2, play: (s) => s.log(62, [0, 0, -d], 1) })).loudest] as const);
      // Plenty of sound cards run at other speeds.
      const speeds: [number, number][] = [];
      for (const rate of [44100, 96000]) { const { out } = await render({ seconds: 1.4, play: (s) => s.log(62, [0, 0, -4], 1) }, 7, rate); speeds.push([rate, 1200 * Math.log2(pitchNear(out.getChannelData(0), hz(62), rate) / hz(62))]); }
      return { speeds, cents, worst, early, slices, peakAt: peakAt / RATE, crowd, still, through, sides, far };
    });
    const off = Math.max(...exact.cents.map(([, c]) => Math.abs(c)));
    check(off < 3, `every log is in tune, worst ${off.toFixed(2)} cents (${exact.cents.map(([m, c]) => `${m}:${c.toFixed(1)}`).join(' ')})`);
    check(exact.worst < 1e-4 && exact.early < 1e-6, `a note booked 3.25 s ahead lands on its sample (largest difference ${exact.worst.toExponential(1)}, before it ${exact.early.toExponential(1)})`);
    const rise = exact.slices.slice(0, 8);
    check(rise.every((s, i) => i === 0 || (s.loud > rise[i - 1].loud && s.centre > rise[i - 1].centre)), `the closing ring climbs: ${rise.map((s) => `${s.loud.toFixed(0)}dB/${Math.round(s.centre)}Hz`).join('  ')}`);
    check(Math.abs(exact.peakAt - 2.4) < 0.06 && exact.slices[8].loud < rise[7].loud - 20, `and lands: asked for 2.400 s, its loudest 40 ms end at ${exact.peakAt.toFixed(3)} s, then ${(exact.slices[8].loud - rise[7].loud).toFixed(0)} dB`);
    check(exact.crowd.peak < -1 && !exact.crowd.clipped, `120 logs, bell, whomp and roar at once peak at ${exact.crowd.peak.toFixed(2)} dBFS (${exact.crowd.raw.toFixed(1)} before the limiter)`);
    check(exact.still.peak < -90, `nothing asked for, nothing heard (${exact.still.peak.toFixed(0)} dBFS)`);
    check(Math.abs(exact.through) < 0.5, `quiet sounds pass the limiter unchanged (${exact.through.toFixed(2)} dB)`);
    check(exact.sides[0] < -6 && exact.sides[1] > 6 && exact.sides[2] < -6, `west is left, east is right, and turning round swaps them (${exact.sides.map((s) => s.toFixed(1)).join(', ')} dB)`);
    check(exact.speeds.every(([, c]) => Math.abs(c) < 3), `other sound cards work too (${exact.speeds.map(([r, c]) => `${r} Hz: ${c.toFixed(1)} cents`).join(', ')})`);
    console.log(`      distance: ${exact.far.map(([d, l]) => `${d} m ${l.toFixed(1)}`).join('   ')} dBA`);
  }
} finally {
  await browser.close();
}
console.log(wrong.length ? `\n${wrong.length} wrong` : '\nAll well');
process.exit(wrong.length ? 1 : 0);
