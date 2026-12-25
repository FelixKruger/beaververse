import { BOOM } from '../shared/plan.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAM, inTown, SPOTS } from '../shared/plan.ts';
import { readThing } from '../shared/thing.ts';
import { finishable, INTRO, LINES, Nudges, WHERE } from '../src/play/nudges.ts';
import type { Scene } from '../src/play/nudges.ts';
import { LEANINGS, PICKS, Taste } from '../src/play/taste.ts';
import type { Leaning } from '../src/play/taste.ts';

const scene = (more: Partial<Scene> = {}): Scene => ({ place: null, near: [], last: [], alone: true, friends: 0, agent: false, hasLog: false, myLogs: 0, gapOpen: true, hour: 0.5, visits: 1, still: 5, asked: [], ...more });
/** A clock the test turns by hand. */
const clock = () => { const c = { ms: 1e12, now: () => c.ms, wait(s: number) { c.ms += s * 1000; } }; return c; };
const knows = (...ids: Leaning[]): Taste => {
  const t = new Taste(JSON.stringify({ v: 1, on: true, at: Date.now(), weight: Object.fromEntries(ids.map((id, i) => [id, 20 - i * 5])), done: {}, which: {}, denied: [] }));
  assert.deepEqual(t.leans(), ids);
  return t;
};
const BANNED = /\b(unlock|journey|amazing|magical|magic|epic|awesome|discover|explore|adventure|community|submit|click|ai)\b|[!—–]/i;

test('it says why, and the why is true', () => {
  const c = clock(), t = new Taste(undefined, c.now);
  assert.deepEqual(t.beads(), []);
  for (let i = 0; i < 4; i++) { t.saw('ring:log-3'); c.wait(2); }
  const [bead] = t.beads();
  assert.equal(bead!.id, 'sound');
  assert.equal(bead!.why, 'you rang the same log four times');
  assert.ok(bead!.strength > 0 && bead!.strength < 1);
});

test('being told every frame still counts as one go', () => {
  const c = clock(), t = new Taste(undefined, c.now);
  for (let i = 0; i < 600; i++) { t.saw('chew'); c.wait(1 / 60); }
  assert.deepEqual(t.beads(), [], 'and one go is not enough to say anything');
  c.wait(30); t.saw('chew');
  assert.equal(t.beads().find((b) => b.id === 'carving')!.why, 'you stopped to chew twice');
});

test('unknown words and nonsense are ignored', () => {
  const t = new Taste();
  for (const w of ['', ':', 'nothing', 'pick:the moon', 'constructor', '__proto__:x']) t.saw(w);
  t.saw('swim', -4); t.saw('swim', NaN);
  assert.deepEqual(t.beads(), []);
  for (const junk of ['', '{', 'null', '[]', '{"v":1,"weight":{"sound":"lots"},"done":[1],"denied":["moon"]}', '{"v":9}']) assert.deepEqual(new Taste(junk).beads(), []);
});

test('"not me" is final until everything is forgotten', () => {
  const c = clock(), t = new Taste(undefined, c.now), swim = () => { for (let i = 0; i < 5; i++) { t.saw('swim'); c.wait(20); } };
  swim();
  assert.equal(t.beads()[0]!.id, 'water');
  t.correct('water', 'not-me');
  swim();
  assert.ok(!t.beads().some((b) => b.id === 'water'));
  assert.ok(!new Taste(t.save(), c.now).welcome('water'), 'remembered across visits');
  const n = new Nudges(), seen = new Set<string>();
  for (let s = 0; s < 200; s++) { const got = n.next(scene(), t, s); if (got) seen.add(LINES.find((l) => l.id === got.id)!.lean); }
  assert.ok(!seen.has('water') && seen.size >= 4, 'and suggestions leave it alone');
  t.forget();
  assert.deepEqual(t.beads(), []);
  swim();
  assert.equal(t.beads()[0]!.id, 'water');
});

test('stopping stops it watching and steering, but hides nothing', () => {
  const c = clock(), t = new Taste(undefined, c.now);
  for (let i = 0; i < 4; i++) { t.saw('climb'); c.wait(20); }
  t.stop();
  assert.equal(t.on, false);
  assert.deepEqual(t.leans(), []);
  const before = t.beads();
  assert.equal(before.length, 1);
  for (let i = 0; i < 9; i++) { t.saw('swim'); c.wait(20); }
  assert.deepEqual(t.beads(), before);
  assert.equal(new Taste(t.save(), c.now).on, false);
  t.start();
  assert.deepEqual(t.leans(), ['far']);
});

test('it comes back from a save, a little faded', () => {
  const c = clock(), t = new Taste(undefined, c.now);
  for (let i = 0; i < 6; i++) { t.saw('look-close:bell'); c.wait(9); }
  const was = t.beads()[0]!, soon = new Taste(t.save(), c.now).beads()[0]!;
  assert.deepEqual(soon, was);
  c.wait(12 * 86400);
  const later = new Taste(t.save().replace(/"at":\d+/, `"at":${c.ms - 12 * 864e5}`), c.now).beads()[0]!;
  assert.ok(later.strength < was.strength, 'fades with time');
  assert.equal(later.why, 'you looked at the same thing six times');
});

test('a bead is never a diagnosis or a score', () => {
  const c = clock(), t = new Taste(undefined, c.now);
  for (const e of ['chew', 'ring', 'swim', 'look-close', 'climb', 'near-person', 'slap', 'rally', 'sit', 'compose', 'carry', 'jump', 'leave-town', 'steward', 'nook', 'dock', 'bell', 'ring-log', 'seat', 'invite']) for (let i = 0; i < 14; i++) { t.saw(e); c.wait(25); }
  assert.equal(t.beads().length, 6);
  for (const b of t.beads()) { assert.match(b.why, /^(you|the bell)\b/); assert.doesNotMatch(b.why, /\byou are\b|person|type|always|\d/); assert.doesNotMatch(b.why + b.label, BANNED); }
});

test('at least 160 lines, each short, plain, lower case and different', () => {
  assert.ok(LINES.length >= 160, `${LINES.length}`);
  assert.equal(new Set(LINES.map((l) => l.id)).size, LINES.length);
  assert.equal(new Set(LINES.map((l) => l.text)).size, LINES.length);
  for (const { text } of LINES) {
    assert.ok(text.split(/\s+/).length <= 9, `too long: ${text}`);
    assert.equal(text, text.toLowerCase());
    assert.doesNotMatch(text, BANNED);
    assert.ok(text.length <= 56, `will not fit a phone: ${text}`);
  }
  for (const { id } of LEANINGS) assert.ok(LINES.filter((l) => l.lean === id && !l.when.here && !l.when.after).length >= 14, `${id} runs dry too soon`);
});

test('every place it sends you is somewhere a beaver can stand', () => {
  for (const [name, [x, y, z]] of Object.entries(WHERE)) assert.ok(inTown(x, z) || Math.hypot(x - DAM.x, z - DAM.z) < DAM.outer + 2, `${name} is out of town`), assert.ok(y > -1.5 && y <= BOOM.to[1] + 0.5, `${name} is at ${y}`);
  for (const spot of SPOTS.filter((s) => !s.id.startsWith('road-'))) assert.equal(LINES.filter((l) => l.when.here === spot.id).length, 3, spot.id);
});

test('nothing until they have stood still, and the same seed gives the same line', () => {
  const n = new Nudges(), t = new Taste();
  assert.equal(n.next(scene({ still: 3.9 }), t, 1), null);
  const a = n.next(scene(), t, 1);
  assert.ok(a);
  assert.equal(n.next(scene(), t, 1), a);
  assert.notEqual(n.next(scene(), t, 2)!.id, a.id);
});

test('about 60, 25 and 15', () => {
  const t = knows('sound', 'far', 'how'), tally = { first: 0, second: 0, other: 0 }, N = 1500;
  for (let s = 0; s < N; s++) { const lean = LINES.find((l) => l.id === new Nudges().next(scene(), t, s)!.id)!.lean; tally[lean === 'sound' ? 'first' : lean === 'far' ? 'second' : 'other']++; }
  assert.ok(Math.abs(tally.first / N - 0.6) < 0.05, JSON.stringify(tally));
  assert.ok(Math.abs(tally.second / N - 0.25) < 0.05, JSON.stringify(tally));
});

test('never the same twice, never a kind that was ignored twice, and it gets quieter', () => {
  const n = new Nudges(), t = new Taste(), seen = new Set<string>(), after: Record<string, number> = {};
  for (let s = 0; s < 400; s++) {
    const got = n.next(scene({ still: 60, asked: ['chew-the-lowest-note-you-can'] }), t, s);
    if (!got) break;
    assert.ok(!seen.has(got.id) && got.id !== 'chew-the-lowest-note-you-can');
    seen.add(got.id);
    const kind = LINES.find((l) => l.id === got.id)!.kind;
    after[kind] = (after[kind] ?? 0) + 1;
    n.ignored(got.id);
  }
  for (const [kind, times] of Object.entries(after)) assert.ok(times <= (kind === 'friend' || kind === 'agent' ? 1 : 2), `${kind} ${times}`);
  assert.equal(n.next(scene({ still: 60 }), t, 999), null, 'when everything has been waved away it says nothing');
  const m = new Nudges();
  for (let s = 0; s < 3; s++) m.ignored(m.next(scene({ still: 60 }), t, s)!.id);
  assert.equal(m.next(scene({ still: 5 }), t, 50), null, 'after being ignored it waits longer');
});

test('it only says what is true right now', () => {
  const t = new Taste(), all = (s: Partial<Scene>) => { const out = new Set<string>(); for (let i = 0; i < 1500; i++) { const got = new Nudges().next(scene(s), t, i); if (got) out.add(got.text); } return [...out]; };
  assert.ok(!all({ friends: 2, alone: false }).some((x) => /ask someone|a friend could|finish your chord/.test(x)));
  assert.ok(!all({ agent: true }).some((x) => /your (own )?agent could/.test(x)));
  assert.ok(!all({ gapOpen: false }).some((x) => /drips would|leaking|hole in the song/.test(x)));
  assert.ok(!all({}).some((x) => /your own log|\btheirs\b|race them/.test(x)));
  const full = all({ near: [{ kind: 'spot', id: 'spot-meadow', mine: false, empty: false }] });
  const open = all({ near: [{ kind: 'spot', id: 'spot-meadow', mine: false, empty: true }] });
  assert.ok(!full.includes('a horn the whole valley can hear') && open.includes('a horn the whole valley can hear'));
  const beside = Array.from({ length: 300 }, (_, i) => new Nudges().next(scene({ near: [{ kind: 'spot', id: 'spot-meadow', mine: false, empty: true }] }), t, i)!);
  assert.ok(beside.filter((n) => n.act.do === 'compose' && n.act.spot === 'meadow').length > 75, 'what is in front of you comes up first');
  const nook = all({ place: 'nook', near: [{ kind: 'nook', id: 'nook', mine: false }] });
  assert.ok(nook.includes('you could stay here a while') && !nook.includes('there is a bench for two behind the waterfall'));
});

test('knocking on a log can send you to the one facing it', () => {
  const t = knows('sound'), hits = Array.from({ length: 200 }, (_, s) => new Nudges().next(scene({ near: [{ kind: 'rim-log', id: 'log2', mine: false }] }), t, s)!).filter((n) => n.text === 'hear the log across the pond next');
  assert.ok(hits.length > 0);
  const act = hits[0]!.act;
  assert.ok(act.do === 'go' && act.at[0] < 0, 'slot 2 is on the east side, so its partner is west');
});

test('finishing a sentence', () => {
  const n = new Nudges(), done = (kind: Parameters<Nudges['finish']>[0], typed: string, t = knows('company'), s = scene()) => n.finish(kind, typed, s, t);
  assert.equal(done('wish', 'a chair that'), ' remembers who sat in it');
  assert.equal(done('wish', 'a chair that '), 'remembers who sat in it');
  assert.equal(done('wish', 'a chair that rem'), 'embers who sat in it');
  assert.equal(done('wish', 'a chair that remembers who'), ' sat in it');
  assert.equal(done('wish', 'a chair that remembers who sat in it'), null);
  assert.equal(done('wish', 'A Chair that'), ' remembers who sat in it');
  assert.equal(done('wish', 'a bridge that '), 'remembers who crossed it');
  assert.equal(done('thing', 'a chair that'), ' glows when somebody comes near');
  assert.equal(done('thing', 'a chair that', knows('sound')), ' hums when you touch it');
  assert.equal(done('thing', 'a blue chair that hops'), ' when somebody comes near');
  assert.equal(done('thing', 'three mushrooms that', knows('sound')), ' play a note when a tail comes down');
  assert.equal(done('thing', 'a cha'), 'ir that glows when somebody comes near');
  assert.equal(done('thing', 'a frog that spits when', knows('water')), ' a ring crosses the pond');
  assert.equal(done('thing', 'a hat with a frog that', knows('water')), ' spits when a ring crosses the pond');
  assert.equal(done('isle', 'an island where', knows('water')), ' the rain falls up');
  assert.equal(done('isle', 'an isl', knows('water')), 'and where the rain falls up');
  assert.match(done('thing', 'a zeppelin that')!, /^ [a-z ]+$/);
  assert.equal(done('thing', '', knows('sound'), scene({ near: [{ kind: 'spot', id: 'spot-meadow', mine: false, empty: true }] })), 'a giant horn that plays a low note at night');
  for (const [kind, typed] of [['chat', 'i think that'], ['thing', 'a chair.'], ['thing', 'x'.repeat(200)], ['thing', 'zzz'], ['wish', 'İ chair that']] as const) assert.equal(done(kind, typed), null, `${kind} ${typed}`);
});

test('a suggestion never changes under your fingers', () => {
  const n = new Nudges();
  for (const lean of LEANINGS) for (const kind of ['thing', 'hat', 'wish', 'isle'] as const) for (const start of ['', 'a chair that', 'a teapot with', 'a lantern', 'an island where', 'a hat with']) {
    const t = knows(lean.id), rest = n.finish(kind, start, scene(), t);
    if (rest === null) continue;
    const whole = start + rest;
    assert.doesNotMatch(whole, BANNED);
    assert.ok(whole.length < 120 && !/ {2}/.test(whole), whole);
    for (let i = Math.max(start.length, 1); i < whole.length; i++) assert.equal(whole.slice(0, i) + (n.finish(kind, whole.slice(0, i), scene(), t) ?? ''), whole, `${kind}: ${whole.slice(0, i)}|`);
  }
});

test('typing is always safe', () => {
  const n = new Nudges(), t = new Taste(), odd = ['(', '[a-z', 'a chair that (', '\\', 'a  chair  that', '   ', 'that', 'with with with', 'who', 'a 🪵 that', '$& that', 'a chair that remembers who that'];
  for (const kind of ['thing', 'hat', 'isle', 'wish', 'tell', 'chat'] as const) for (const typed of odd) { const got = n.finish(kind, typed, scene(), t); assert.ok(got === null || got.length > 0); }
  assert.ok(finishable().length > 80);
});

test('three questions, nine things to pick up, each one teaches something', () => {
  assert.equal(INTRO.length, 3);
  const taught = new Set<Leaning>();
  for (const q of INTRO) {
    assert.equal(q.answers.length, 3);
    for (const line of [q.ask, q.left, ...q.answers.map((a) => a.says)]) { assert.doesNotMatch(line, BANNED); assert.ok(line.length < 70, line); }
    for (const a of q.answers) {
      const read = readThing(a.thing);
      assert.ok(read.ok, `${a.id}: ${read.ok ? '' : read.why}`);
      const t = new Taste(), leaning = PICKS[a.event.slice(5)]!;
      t.saw(a.event);
      assert.deepEqual(t.beads().map((b) => [b.id, b.why]), [[leaning, `you picked the ${a.event.slice(5)}`]]);
      taught.add(leaning);
    }
    assert.equal(new Set(q.answers.map((a) => PICKS[a.event.slice(5)])).size, 3);
  }
  assert.equal(taught.size, 6);
});
