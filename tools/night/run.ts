// One night in Nearly: a few waiting wishes, a few tries at each, a hard look, and at most one thing put up per wish.
// It runs once and ends. Nothing here starts itself, publishes, pushes or books the next one.
//   node tools/night/run.ts                      up to 2 wishes from the town, real models
//   node tools/night/run.ts --pretend            the whole path with canned answers and no AI
//   node tools/night/run.ts --only w12           just that waiting wish
//   node tools/night/run.ts --only "a bench that hums" --spot meadow     a wish of your own
//   --hold leaves the winners for a person: node tools/night/apply.ts <date> puts them up
//   --items 2 --calls 8 --minutes 30             lower the ceilings, or raise them as far as MOST allows
//   --town <file.json|module.ts>  --nights <folder>  --builder-model <name>  --reviewer-model <name>  --no-pictures (pretend only)
import { closeSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { SPOTS } from '../../shared/plan.ts';
import type { Spot } from '../../shared/plan.ts';
import { readThing } from '../../shared/thing.ts';
import type { Thing } from '../../shared/thing.ts';
import { applyItem } from './apply.ts';
import { claude, codex, jsonIn } from './engines.ts';
import type { Answer, Engine, Question } from './engines.ts';
import { alike, gate, readWish, spotCalled } from './gates.ts';
import { look } from './look.ts';
import type { Seen } from './look.ts';
import { cannedBuilder, cannedReviewer, cannedWishes } from './pretend.ts';
import { VERDICTS, buildPrompt, builderSystem, fixPrompt, reviewPrompt, reviewerSystem } from './prompts.ts';
import { NIGHTS, charterMark, hasNight, readNight, root, today, writeNight } from './record.ts';
import type { Item, Made, Night, Run, Verdict } from './record.ts';
import { fileSource, openSource } from './source.ts';
import type { Source, Waiting } from './source.ts';

/** No flag goes past these. */
export const MOST = { items: 5, calls: 20, minutes: 90 } as const;
const CALL_MS = 6 * 60_000;
/** The diary is public. In town, only the person who made a wish can read it. */
const PRIVATE = '(private: the town promised not to show it)';

export interface Hands { source: Source; builder: Engine; reviewer: Engine; look: ((thing: Thing, spot: Spot, name: string) => Promise<Seen>) | null; shelf: Thing[]; now(): Date; say(line: string): void }
export interface Plan { how: Run['how']; items: number; calls: number; minutes: number; hold: boolean; only?: string; spot?: string; nights: string; date: string }

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z]{4,}/g) ?? []);
/** The open spot whose question is closest to the wish. With nothing in common, the roomiest. */
export function bestSpot(text: string, open: Spot[]): Spot | null {
  const w = words(text), score = (s: Spot) => [...words(`${s.asks} ${s.id}`)].filter((q) => w.has(q)).length * 10 + (s.hangs ? (/\bhang/.test(text) ? 8 : -20) : 0) + s.size;
  return [...open].sort((a, b) => score(b) - score(a))[0] ?? null;
}

/** Oldest first, one per person, each with a spot nobody else has tonight. */
export function choose(waiting: Waiting[], taken: Set<string>, most: number): { wish: Waiting; spot: Spot }[] {
  const out: { wish: Waiting; spot: Spot }[] = [], people = new Set<string>(), used = new Set(taken);
  for (const wish of [...waiting].sort((a, b) => Number(!!b.priority) - Number(!!a.priority) || a.at - b.at)) {
    if (out.length >= most) break;
    if (people.has(wish.by)) continue;
    const asked = spotCalled(wish.spot), spot = asked && !used.has(asked.id) ? asked : bestSpot(wish.text, SPOTS.filter((s) => !used.has(s.id)));
    if (!spot) break;
    people.add(wish.by); used.add(spot.id); out.push({ wish, spot });
  }
  return out;
}

function readVerdicts(raw: unknown, count: number): { verdicts: Verdict[]; best: number } | null {
  const r = raw as { things?: unknown[]; best?: unknown } | null;
  if (!Array.isArray(r?.things) || r.things.length !== count) return null;
  const verdicts: Verdict[] = [];
  for (const q of r.things as Record<string, unknown>[]) {
    if (q?.says !== 'pass' && q?.says !== 'fix' && q?.says !== 'no') return null;
    verdicts.push({ says: q.says, reasons: (Array.isArray(q.reasons) ? q.reasons : []).map((s) => String(s).slice(0, 400)).slice(0, 6), fix: typeof q.fix === 'string' ? q.fix.slice(0, 600) : '' });
  }
  return { verdicts, best: typeof r.best === 'number' ? Math.round(r.best) - 1 : 0 };
}

export async function runNight(plan: Plan, n: Hands): Promise<{ run: Run; file: string }> {
  if (plan.how === 'real' && n.builder.family === n.reviewer.family) throw new Error('The builder and the reviewer come from the same family. Somebody else has to look.');
  const ceilings = { items: Math.min(plan.items, MOST.items), calls: Math.min(plan.calls, MOST.calls), minutes: Math.min(plan.minutes, MOST.minutes) };
  const began = n.now(), left = () => began.getTime() + ceilings.minutes * 60_000 - n.now().getTime();
  const run: Run = { began: began.toISOString(), ended: null, how: plan.how, charter: charterMark(), ceilings, set: null, waiting: 0, calls: [], items: [], stopped: null, said: '' };
  const night: Night = readNight(plan.nights, plan.date), before = night.runs.flatMap((r) => r.items).length;
  night.runs.push(run);
  const save = () => writeNight(plan.nights, night);

  /** Null means the night is over: a limit, a ceiling or an engine that is not there. */
  const ask = async (who: 'builder' | 'reviewer', q: Omit<Question, 'ms'>): Promise<Answer | null> => {
    const engine = n[who];
    if (run.calls.length >= ceilings.calls) { run.stopped = `That was all ${ceilings.calls} model calls for one night.`; return null; }
    if (left() < 20_000) { run.stopped = `The ${ceilings.minutes} minutes were up.`; return null; }
    const a = await engine.ask({ ...q, ms: Math.min(CALL_MS, left()) });
    run.calls.push({ who, engine: engine.name, model: a.model, tokens: a.tokens, seconds: a.seconds, ok: a.ok, ...(a.trouble ? { trouble: a.trouble } : {}) });
    save();
    if (a.ok) return a;
    run.stopped = a.limit ? `${engine.name} said its limit was reached, so the night ended there.` : `${engine.name} could not answer: ${a.trouble}`;
    return null;
  };

  const waiting = await n.source.waiting(), standing = await n.source.standing();
  let picked: { wish: Waiting; spot: Spot }[];
  if (plan.only) {
    const known = waiting.find((w) => w.id === plan.only), wish = known ?? { id: `asked-${began.getTime().toString(36)}`, text: plan.only, spot: plan.spot ?? null, by: 'whoever ran this', at: began.getTime(), open: true };
    picked = choose([wish], new Set(standing.map((s) => s.spot)), 1);
  } else picked = choose(waiting, new Set(standing.map((s) => s.spot)), ceilings.items);
  run.waiting = waiting.length;
  const known = [...standing.map((s) => s.thing), ...n.shelf];
  save();

  for (const [i, { wish, spot }] of picked.entries()) {
    if (run.stopped) break;
    // Half an item helps nobody, so only start one that can also be reviewed.
    if (run.calls.length + 2 > ceilings.calls) { run.stopped = `That was all ${ceilings.calls} model calls for one night.`; break; }
    const text = readWish(wish.text);
    const item: Item = { id: `${plan.date}-${before + i + 1}`, wish: { id: wish.id, text: text.ok && wish.open ? text.text : PRIVATE }, spot: spot.id, made: [], chosen: null, placed: null, note: '' };
    run.items.push(item);
    if (!text.ok) { item.note = text.why; save(); continue; }
    n.say(`${item.id}  "${text.text}"  for ${spot.id}`);

    /** Gates first, then pictures. Pictures cost time, so only what passed gets its portrait. */
    const inspect = async (raw: unknown, round: 1 | 2, others: Thing[]): Promise<Made> => {
      const g = gate(raw, spot, others), made: Made = { round, thing: g.thing, refused: g.why, measures: g.measures, pictures: [], verdict: null };
      item.made.push(made);
      n.say(`  ${g.thing?.name ?? 'unreadable'}: ${g.why.length ? g.why.join(' ') : 'through the checks'}`);
      if (g.why.length || !g.thing || !n.look) return made;
      try {
        const seen = await n.look(g.thing, spot, `${item.id}-${item.made.length}`);
        made.pictures = seen.pictures.map((p) => ({ ...p, file: relative(root, p.file).replaceAll('\\', '/') })); run.set = seen.set;
      } catch (e) { made.refused.push(`No picture could be taken of it: ${(e as Error).message}`); }
      return made;
    };
    /** Everything in one question, so the reviewer can compare. */
    const review = async (list: Made[]): Promise<number | null> => {
      const a = await ask('reviewer', { system: reviewerSystem(readFileSync(join(root, 'world/charter.md'), 'utf8')), text: reviewPrompt(spot, list), pictures: list.flatMap((m) => m.pictures.map((p) => join(root, p.file))), schema: VERDICTS });
      if (!a) return null;
      const read = readVerdicts(jsonIn(a.text), list.length);
      if (!read) { item.note = 'The reviewer gave an answer nobody could read. Nothing goes up without one.'; return null; }
      list.forEach((m, k) => { m.verdict = read.verdicts[k]!; n.say(`  ${m.thing!.name}: ${m.verdict.says}. ${m.verdict.reasons.join(' ')}`); });
      return read.best;
    };
    const winner = (list: Made[], best: number | null) => { const ok = (m?: Made) => m?.verdict?.says === 'pass'; return best !== null && ok(list[best]) ? list[best]! : list.find(ok) ?? null; };

    const a = await ask('builder', { system: builderSystem(readFileSync(join(root, 'world/charter.md'), 'utf8')), text: buildPrompt(text.text, spot, known) });
    if (!a) { item.note = 'Not reached tonight.'; save(); break; }
    const tries = (jsonIn(a.text)?.things ?? []) as unknown[], first: Made[] = [];
    if (!Array.isArray(tries) || !tries.length) item.note = 'Nothing readable came back from the builder.';
    else for (const raw of tries.slice(0, 3)) {
      if (left() < 30_000) { run.stopped = `The ${ceilings.minutes} minutes were up.`; break; }
      first.push(await inspect(raw, 1, [...known, ...first.flatMap((m) => (m.thing ? [m.thing] : []))]));
    }
    const fit = first.filter((m) => !m.refused.length);
    let won: Made | null = null;
    if (fit.length && !run.stopped) {
      const best = await review(fit);
      won = winner(fit, best);
      const near = best !== null && fit[best]?.verdict?.says === 'fix' ? fit[best]! : fit.find((m) => m.verdict?.says === 'fix');
      if (!won && near && !run.stopped && run.calls.length + 2 <= ceilings.calls) {
        const b = await ask('builder', { system: builderSystem(readFileSync(join(root, 'world/charter.md'), 'utf8')), text: fixPrompt(near.thing!, near.verdict!, spot) });
        const raw = b ? jsonIn(b.text) : null;
        if (raw) {
          const again = await inspect(raw.things?.[0] ?? raw, 2, known);
          if (!again.refused.length) { await review([again]); won = winner([again], 0); }
        }
      }
    }
    if (won) {
      item.chosen = item.made.indexOf(won); known.push(won.thing!);
      const others = item.made.filter((m) => m !== won && m.verdict?.says === 'pass').length;
      item.note = plan.hold ? `"${won.thing!.name}" passed and is waiting for a person.` : await applyItem(item, n.source);
      if (others) item.note += ` ${others === 1 ? 'Another version also passed and is' : `${others} other versions also passed and are`} kept here.`;
    } else if (!item.note) {
      const why = item.made.flatMap((m) => [...m.refused, ...(m.verdict?.reasons ?? [])])[0];
      item.note = run.stopped ? 'Not finished tonight.' : `Nothing good enough yet. ${why ?? ''}`.trim();
    }
    // A wish that ran out of night, or that a machine could not read, simply waits for the next one.
    if (!won && !run.stopped && item.made.some((m) => m.verdict) && !plan.only) await n.source.settle(wish.id, 'not-this-time', item.note);
    n.say(`  ${item.note}`);
    save();
  }

  const up = run.items.filter((i) => i.placed).length, held = run.items.filter((i) => i.chosen !== null && !i.placed).length;
  run.said = !picked.length ? (waiting.length ? 'Wishes were waiting, but every open spot is taken. Nothing was made.' : 'Nobody asked for anything. Nothing was made, and the town is as you left it.')
    : [`${run.items.length === 1 ? 'One wish' : `${run.items.length} wishes`} looked at.`, up ? `${up === 1 ? 'One thing' : `${up} things`} went up.` : '', held ? `${held === 1 ? 'One is' : `${held} are`} waiting for a person.` : '', !up && !held ? 'Nothing went up.' : '', run.stopped ?? ''].filter(Boolean).join(' ');
  run.ended = n.now().toISOString();
  return { run, file: save() };
}

/** Contributed things in world/things, so the night never repeats one. */
export function shelf(): Thing[] {
  const dir = join(root, 'world/things');
  return readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => { try { const t = readThing(JSON.parse(readFileSync(join(dir, f), 'utf8'))); return t.ok ? [t.thing] : []; } catch { return []; } });
}

/** Two nights at once would pick the same wishes. A lock older than the longest night is a leftover. */
function lock(): () => void {
  const at = join(root, 'data/night.lock');
  mkdirSync(join(root, 'data'), { recursive: true });
  try { if (Date.now() - statSync(at).mtimeMs > (MOST.minutes + 10) * 60_000) rmSync(at); } catch { /* no lock */ }
  try { closeSync(openSync(at, 'wx')); } catch { throw new Error('A night is already running. If you are sure it is not, delete data/night.lock.'); }
  return () => rmSync(at, { force: true });
}

async function main(): Promise<void> {
  const s = { type: 'string' } as const, b = { type: 'boolean' } as const;
  const { values: v } = parseArgs({ options: { pretend: b, hold: b, 'no-pictures': b, only: s, spot: s, items: s, calls: s, minutes: s, town: s, nights: s, 'builder-model': s, 'reviewer-model': s } });
  const count = (raw: string | undefined, usual: number) => { const c = raw === undefined ? usual : Number(raw); if (!Number.isInteger(c) || c < 1) throw new Error(`"${raw}" should be a whole number from 1 up.`); return c; };
  const how = v.pretend ? 'pretend' : 'real', artifacts = join(root, 'artifacts/night');
  if (v['no-pictures'] && !v.pretend) throw new Error('The reviewer needs pictures. --no-pictures only works with --pretend.');
  if (v.spot && !spotCalled(v.spot)) throw new Error(`There is no spot called "${v.spot}". Spots: ${SPOTS.map((q) => q.id).join(', ')}.`);
  const unlock = lock(), date = today();
  try {
    let source: Source;
    if (v.pretend && !v.town) { const at = join(artifacts, 'pretend-town.json'); rmSync(at, { force: true }); source = fileSource(at); cannedWishes(at); } else source = await openSource(v.town);
    const nights = v.nights ? resolve(root, v.nights) : v.pretend ? artifacts : NIGHTS;
    if (hasNight(nights, date)) console.log(`There is already a run for ${date}. This one is added after it.`);
    const { run, file } = await runNight(
      { how, items: count(v.items, 2), calls: count(v.calls, 8), minutes: count(v.minutes, 30), hold: v.hold ?? false, only: v.only, spot: v.spot, nights, date },
      { source, builder: v.pretend ? cannedBuilder() : claude(v['builder-model']), reviewer: v.pretend ? cannedReviewer() : codex(v['reviewer-model']), look: v['no-pictures'] ? null : (t, spot, name) => look(t, spot, join(artifacts, 'pictures', name)), shelf: shelf(), now: () => new Date(), say: (l) => console.log(l) },
    );
    const spent = run.calls.reduce((q, c) => q + (c.tokens ? c.tokens.in + c.tokens.out : 0), 0);
    console.log(`\n${run.said}\n${run.calls.length} model calls${how === 'pretend' ? ', all pretend' : `, ${spent.toLocaleString('en')} tokens where the engine said`}. Written to ${relative(root, file).replaceAll('\\', '/')}`);
  } finally { unlock(); }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) await main().catch((e: Error) => { console.error(e.message); process.exitCode = 1; });
