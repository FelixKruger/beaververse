import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, BOOK, closingShape, CROWD, hz, make, phrase, reach, sculptTape, Sound } from '../src/play/sound.ts';
import { SCALE } from '../shared/log.ts';
import { rng } from '../src/engine/noise.ts';

const here: [number, number, number] = [0, 0, -4], north: [number, number, number] = [0, 0, -1];

/** How strongly `freq` sounds in a stretch of tape. */
function strength(x: Float32Array, rate: number, freq: number, from: number, seconds: number): number {
  const a = Math.round(from * rate), n = Math.round(seconds * rate), w = (2 * Math.PI * freq) / rate;
  let re = 0, im = 0;
  for (let i = 0; i < n; i++) { const v = (x[a + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)); re += v * Math.cos(w * i); im += v * Math.sin(w * i); }
  return Math.hypot(re, im) / n;
}

test('every tape is a real sound: finite, heard, never over the top, and quiet at both ends', () => {
  for (const [name, { takes }] of Object.entries(BOOK)) for (let take = 0; take < takes; take++) {
    const { sides, loop, length } = make(name, take);
    for (const side of sides) {
      let peak = 0, sum = 0, step = 0;
      for (let i = 0; i < length; i++) { assert.ok(Number.isFinite(side[i]), `${name} ${take} sample ${i}`); peak = Math.max(peak, Math.abs(side[i])); sum += side[i]; if (i) step = Math.max(step, Math.abs(side[i] - side[i - 1])); }
      assert.ok(peak > 0.05 && peak <= 1.0001, `${name} ${take} peaks at ${peak}`);
      assert.ok(Math.abs(sum / length) < 0.01, `${name} ${take} leans to one side`);
      if (loop) assert.ok(Math.abs(side[0] - side[length - 1]) <= step, `${name} clicks where it loops`);
      else assert.ok(Math.abs(side[length - 1]) < 1e-3, `${name} ${take} stops before it is finished`);
    }
  }
});

test('a log is in tune to a cent, and its upper voices die first', () => {
  for (const midi of SCALE) {
    const { sides: [x], rate } = make(`log ${midi}`), f = hz(midi), at = (cents: number) => strength(x, rate, f * 2 ** (cents / 1200), 0.02, 0.8);
    let best = -30;
    for (let c = -30; c <= 30; c += 0.5) if (at(c) > at(best)) best = c;
    assert.ok(Math.abs(best) <= 2, `log ${midi} is ${best} cents off`);
    if (f * 4 > 6000) continue;
    const fall = (freq: number) => strength(x, rate, freq, 0.25, 0.15) / strength(x, rate, freq, 0, 0.15);
    assert.ok(fall(f * 3.98) < fall(f) * 0.6, `log ${midi} rings like metal`);
  }
});

test('the closing ring climbs all the way and is loudest at the very end', () => {
  for (const seconds of [0.6, 2.4, 4.8]) {
    const { loud, colour, tone, wide } = closingShape(seconds), last = loud.length - 1;
    assert.equal(loud.indexOf(Math.max(...loud)), last);
    for (let i = 1; i <= last; i++) assert.ok(colour[i] > colour[i - 1] && tone[i] > tone[i - 1] && wide[i] <= wide[i - 1]);
    assert.ok(loud[0] === 0 && wide[last] === 0);
    assert.ok(Math.abs(12 * Math.log2(tone[last] / hz(86))) < 0.01, 'it should end on a D');
  }
});

test('the town hums in its own scale, and answers in reverse', () => {
  const roll = rng(5);
  for (let i = 0; i < 300; i++) {
    const notes = phrase(roll), back = answer(notes);
    assert.ok(notes.length >= 3 && notes.length <= 5);
    for (const n of notes) assert.ok((SCALE as readonly number[]).includes(n.midi), `${n.midi}`);
    assert.deepEqual(back.map((n) => n.midi), notes.map((n) => n.midi).reverse());
    for (let k = 1; k < notes.length; k++) assert.ok(Math.abs(notes[k].at - notes[k - 1].at - notes[k - 1].long) < 1e-9);
  }
});

test('sounds fade with distance and never vanish suddenly', () => {
  assert.equal(reach(0), 1);
  for (let d = 1; d < 200; d++) assert.ok(reach(d) <= reach(d - 1) && reach(d - 1) - reach(d) < 0.12);
  assert.ok(reach(20) < 0.4 && reach(20) > 0.2 && reach(80) < 0.08);
});

test('a tape drawn by the hands that carve is the tape the page would have drawn, and a phone gets its own coarser one', () => {
  for (const [name, take] of [['log 62', 0], ['slap water', 2], ['river', 0], ['step snow', 0]] as const) {
    const here = make(name, take), away = sculptTape(name, take, false), phone = sculptTape(name, take, true);
    here.sides.forEach((side, i) => assert.deepEqual(away.getAttribute(`tape-${i}`).array, side, name));
    assert.equal(away.getAttribute('tape-rate').getX(0), here.rate);
    assert.ok(phone.getAttribute('tape-0').count < here.length || !name.startsWith('log'), name);
    assert.deepEqual(make(name, take).sides, here.sides, 'and the page goes on drawing as before');
  }
  assert.equal(sculptTape('space', 0, false, 44100).getAttribute('tape-rate').getX(0), 44100, 'the room is drawn to fit the sound card');
});

/** Just enough of a browser to watch what gets booked. */
function studio() {
  const started: { at: number; stopped: number }[] = [], made: string[] = [];
  const param = () => { const p: Record<string, unknown> = { value: 0 }; for (const m of ['setValueAtTime', 'setTargetAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setValueCurveAtTime', 'cancelScheduledValues']) p[m] = () => p; return p; };
  const node = (kind: string) => {
    made.push(kind);
    const parts: Record<string, unknown> = {}, play = { at: Infinity, stopped: Infinity };
    return new Proxy(parts, {
      get: (_, key: string) => {
        if (key === 'connect') return (to: unknown) => to;
        if (key === 'setPeriodicWave') return () => {};
        if (key === 'start') return (at = 0) => { play.at = at; started.push(play); };
        if (key === 'stop') return (at = 0) => { play.stopped = at; };
        return (parts[key] ??= param());
      },
    });
  };
  const ctx = { currentTime: 10, sampleRate: 48000, state: 'running', outputLatency: 0, destination: {}, resume: async () => { ctx.state = 'running'; }, suspend: async () => { ctx.state = 'suspended'; }, createPeriodicWave: () => ({}) } as Record<string, unknown> & { currentTime: number; state: string };
  const booth = new Proxy(ctx, { get: (c, key: string) => (key in c ? c[key] : key.startsWith('create') ? () => node(key.slice(6)) : undefined) });
  const look = { hidden: false, changed: () => {} };
  Object.assign(globalThis, {
    AudioBuffer: class { duration: number; constructor({ length, sampleRate }: { length: number; sampleRate: number }) { this.duration = length / sampleRate; } copyToChannel(): void {} },
    document: { get hidden() { return look.hidden; }, addEventListener: (_: string, act: () => void) => { look.changed = act; } },
  });
  return { ctx, started, made, look, booth: booth as unknown as AudioContext };
}
function use(s: Sound): void {
  s.listen(here, north);
  s.log(62, here, 1); s.bell(here, 1); for (const on of ['water', 'wood', 'ground'] as const) s.slap(here, 1, on);
  s.splash(here, 1); s.closing(here, 1); s.whomp(here, 1); s.roar(); s.chew(50, 1); s.thunk(here, 1); s.creak(here, 1); s.frog(here); s.chord(1);
  for (const on of ['wood', 'grass', 'stone', 'water'] as const) s.step(here, on, 1);
  for (const mood of ['effort', 'yelp', 'happy', 'huh', 'sneeze', 'hello'] as const) s.voice(here, mood);
  for (const mood of ['chirp', 'think', 'glad', 'hello', 'bye'] as const) s.companion(here, mood);
  for (const kind of ['tap', 'open', 'close', 'yes', 'ghost'] as const) s.ui(kind);
  s.step(here, 'snow', 1); s.skim(here, 14, 2); s.windUp(here); s.twang(here); s.leafOpen(here); s.leafShut(here); s.heap(here); s.bonk(here, 9); s.cloud(here);
  s.beds({ belly: 0.7, meadow: 0.5, brink: 0.2 }); s.beds({ belly: 0, meadow: 0, brink: 0 });
  s.hush(true); s.hush(false);
}

test('before it is woken it does nothing at all, and it cannot break', () => {
  let contexts = 0;
  const { booth } = studio(), s = new Sound(() => { contexts++; return booth; });
  s.beds({ water: 1, ride: 0.5, under: 1, tunnel: 1, night: 1, falls: 1, wind: 1 }); use(s); s.mute(true); s.mute(false);
  assert.equal(contexts, 0);
  assert.equal(s.awake, false);
  s.wake(); s.wake();
  assert.equal(contexts, 1);
  assert.equal(s.awake, true);
  use(s);
});

test('a note booked ahead starts exactly then', () => {
  const { started, booth } = studio(), s = new Sound(() => booth);
  s.listen(here, north); s.wake();
  const before = started.length;
  s.log(62, here, 1, 3.3); s.log(62, here, 1); s.bell(here, 1, 7.25); s.log(62, here, 1, -1);
  assert.deepEqual(started.slice(before).map((v) => v.at), [13.3, 10, 17.25, 10]);
});

test('a crowd is held to its size, and the faint and far give way to the loud and near', () => {
  const { started, booth } = studio(), s = new Sound(() => booth);
  s.listen([0, 0, 0], north); s.wake();
  const before = started.length;
  for (let i = 0; i < CROWD; i++) s.step([0, 0, -30], 'grass', 1);
  assert.equal(started.length - before, CROWD);
  for (let i = 0; i < 10; i++) s.log(62, here, 1);
  s.step([0, 0, -60], 'grass', 1);
  const now = started.slice(before);
  assert.equal(now.length, CROWD + 10, 'a far step should not get in');
  assert.equal(now.filter((v) => v.stopped === Infinity).length, CROWD);
});

test('muted means nothing is booked, and the engine sleeps', async () => {
  const { ctx, started, booth } = studio(), s = new Sound(() => booth);
  s.listen(here, north); s.wake(); s.log(62, here, 1, 4);
  s.mute(true);
  const before = started.length;
  use(s);
  assert.equal(started.length, before);
  await new Promise((ok) => setTimeout(ok, 300));
  assert.equal(String(ctx.state), 'suspended');
  assert.ok(started[before - 1].stopped < 14, 'what was already booked is dropped');
  s.mute(false);
  s.log(62, here, 1);
  assert.ok(String(ctx.state) === 'running' && started.length > before);
});

test('when nobody is looking the town goes quiet, and comes back', async () => {
  const { ctx, started, look, booth } = studio(), s = new Sound(() => booth);
  s.wake();
  look.hidden = true; look.changed();
  const before = started.length;
  s.roar();
  assert.equal(started.length, before);
  await new Promise((ok) => setTimeout(ok, 300));
  assert.equal(String(ctx.state), 'suspended');
  look.hidden = false; look.changed();
  s.roar();
  assert.ok(String(ctx.state) === 'running' && started.length > before);
});

test('the humming needs dusk, twenty quiet seconds, and permission', () => {
  const { ctx, made, booth } = studio(), s = new Sound(() => booth), hums = () => made.filter((k) => k === 'Oscillator').length;
  s.wake();
  const wait = (seconds: number) => { for (let t = 0; t < seconds; t += 0.1) { ctx.currentTime += 0.1; s.listen(here, north); } };
  s.beds({ night: 0 }); wait(60);
  assert.equal(hums(), 0, 'not by day');
  s.beds({ night: 0.7 });
  for (let i = 0; i < 10; i++) { s.slap(here, 1, 'water'); wait(8); }
  assert.equal(hums(), 0, 'not while somebody plays');
  s.log(62, here, 1);
  s.hush(true); wait(60);
  assert.equal(hums(), 0, 'not when hushed');
  s.hush(false); wait(60);
  assert.ok(hums() > 0);
});
