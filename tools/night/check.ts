// Reads everything in world/ and says, in plain words, what will not work. Exits with 1 if there is anything.
//   node tools/night/check.ts                             the whole world
//   node tools/night/check.ts world/things/my-thing.json  just yours, compared with everything else there
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { ISLE_BYTES, readIsle } from '../../shared/isle.ts';
import { SPOTS } from '../../shared/plan.ts';
import { readTown } from '../../shared/room.ts';
import { readThing } from '../../shared/thing.ts';
import type { Thing } from '../../shared/thing.ts';
import { gate, nameTrouble, readWish, spotCalled } from './gates.ts';
import type { Measures } from './gates.ts';
import type { Night } from './record.ts';
import { root } from './record.ts';

export interface Report { file: string; what: 'thing' | 'island' | 'night' | 'other'; name: string; problems: string[]; measures?: Measures }
type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => !!v && typeof v === 'object' && !Array.isArray(v);

/** A contributed thing is a Thing with two extra lines for people: which spot it was made for, and who to thank. */
export function checkThing(raw: unknown, others: Thing[]): { problems: string[]; measures?: Measures } {
  const { spot, by } = isObject(raw) ? raw : ({} as Loose), problems: string[] = [];
  const place = typeof spot === 'string' ? spotCalled(spot) : null;
  if (spot !== undefined && !place) problems.push(`There is no spot called ${JSON.stringify(spot)}. Spots: ${SPOTS.map((s) => s.id).join(', ')}.`);
  if (by !== undefined && (typeof by !== 'string' || by.length > 39 || !/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(by))) problems.push('"by" is a name to thank, up to 39 letters. No links or addresses.');
  const g = gate(raw, place, others);
  return { problems: [...problems, ...g.why], ...(g.measures ? { measures: g.measures } : {}) };
}

/** An island always opens, so this says what would quietly change when it does. */
export function checkIsle(raw: unknown, bytes: number): string[] {
  const isle = readIsle(raw), problems: string[] = [];
  if (!isle) return ['It needs "v": 1 at the top.'];
  if (bytes > ISLE_BYTES) problems.push(`It is ${Math.ceil(bytes / 1000)} kB. An island may be ${ISLE_BYTES / 1000} kB.`);
  const name = nameTrouble(isle.name);
  if (name) problems.push(name);
  const r = raw as Loose;
  for (const part of ['land', 'sky', 'air', 'falls', 'water', 'trees'] as const) {
    const given = isObject(r[part]) ? r[part] : {}, kept = isle[part] as unknown as Loose;
    for (const [k, v] of Object.entries(given)) {
      if (!(k in kept)) problems.push(`"${part}.${k}" is not something an island has. It would be ignored.`);
      else if (kept[k] !== (typeof v === 'string' ? v.toLowerCase() : v)) problems.push(`"${part}.${k}" is ${JSON.stringify(v)}, which would turn into ${JSON.stringify(kept[k])}.`);
    }
  }
  for (const [i, q] of (Array.isArray(r.things) ? r.things : []).entries()) {
    const t = readThing(isObject(q) ? q.thing : null);
    if (!t.ok) problems.push(`Thing ${i + 1} would be left out. ${t.why}`);
  }
  return problems;
}

/** The night's diary has to add up: nothing stands that was not passed, and nobody's details are in it. */
export function checkNight(raw: unknown, date: string): string[] {
  const n = raw as Night, problems: string[] = [];
  if (!isObject(raw) || n.v !== 1 || !Array.isArray(n.runs)) return ['This is not a night the town can read.'];
  if (n.date !== date) problems.push(`It says ${n.date} inside, but the file is called ${date}.`);
  for (const item of n.runs.flatMap((r) => r.items ?? [])) {
    const won = item.chosen === null ? null : item.made?.[item.chosen];
    if (item.placed && (won?.verdict?.says !== 'pass' || won.refused.length)) problems.push(`${item.id} was put up without a pass.`);
    if (item.placed && !won?.pictures.length) problems.push(`${item.id} was put up without a picture.`);
    if (!item.wish.text.startsWith('(') && !readWish(item.wish.text).ok) problems.push(`${item.id} has something private in its wish.`);
  }
  return problems;
}

/** The exported town. Anything it holds that cannot be read would silently be missing after a fresh start. */
function checkTown(raw: unknown): string[] {
  const town = readTown(raw, 0), given = (raw as Loose)?.things;
  if (!town) return ['This is not a town file the server can start from.'];
  return Array.isArray(given) && given.length !== town.pieces.length ? [`${given.length - town.pieces.length} of its things cannot be read and would be left out.`] : [];
}

/** Island links, for a file that lists other people's repositories. */
const checkLinks = (list: unknown[]): string[] => list.flatMap((q, i) => (isObject(q) && 'repo' in q && !/^[\w.-]+\/[\w.-]+$/.test(String(q.repo)) ? [`Link ${i + 1} should have a "repo" like "your-name/your-island".`] : []));

const jsonFiles = (dir: string) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.json')).map((f) => join(dir, f)) : []);

export function checkWorld(only: string[] = [], base = join(root, 'world')): Report[] {
  const every = [...['town.json'].map((f) => join(base, f)).filter(existsSync), ...jsonFiles(join(base, 'things')), ...jsonFiles(join(base, 'isles')), ...jsonFiles(join(base, 'night'))], wanted = only.map((f) => resolve(f));
  const things = every.filter((f) => f.startsWith(join(base, 'things'))).flatMap((file) => { try { const t = readThing(JSON.parse(readFileSync(file, 'utf8'))); return t.ok ? [{ file, thing: t.thing }] : []; } catch { return []; } });
  return (wanted.length ? wanted : every).map((file) => {
    const inside = relative(root, file);
    const report: Report = { file: (inside.startsWith('..') ? file : inside).replaceAll('\\', '/'), what: 'other', name: basename(file), problems: [] };
    if (!existsSync(file)) return { ...report, problems: ['There is no such file.'] };
    if (!/^[a-z0-9-]+\.json$/.test(basename(file))) report.problems.push('Call the file something like "my-thing.json": small letters, digits and hyphens.');
    const text = readFileSync(file, 'utf8');
    let raw: unknown;
    try { raw = JSON.parse(text); } catch (e) { report.problems.push(`This is not JSON a machine can read. ${(e as Error).message}.`); return report; }
    if (isObject(raw) && typeof raw.name === 'string') report.name = raw.name;
    const folder = relative(base, file).replaceAll('\\', '/').split('/')[0];
    if (folder === 'town.json') report.problems.push(...checkTown(raw));
    else if (folder === 'night') { report.what = 'night'; report.problems.push(...checkNight(raw, basename(file, '.json'))); }
    else if (folder === 'isles' || (folder !== 'things' && isObject(raw) && 'land' in raw)) {
      if (isObject(raw) && 'land' in raw) { report.what = 'island'; report.problems.push(...checkIsle(raw, Buffer.byteLength(text))); }
      else report.problems.push(...checkLinks(Array.isArray(raw) ? raw : isObject(raw) ? Object.values(raw).filter(Array.isArray).flat() : []));
    } else {
      report.what = 'thing';
      const { problems, measures } = checkThing(raw, things.filter((t) => t.file !== file).map((t) => t.thing));
      report.problems.push(...problems); report.measures = measures;
    }
    return report;
  });
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const reports = checkWorld(process.argv.slice(2)), bad = reports.filter((r) => r.problems.length);
  for (const r of reports) {
    const m = r.measures, size = m ? `, ${m.wide} by ${m.tall} by ${m.deep} m, ${m.pieces} pieces` : '';
    console.log(`${r.problems.length ? 'Not yet' : 'Fine   '}  ${r.file}  "${r.name}"${size}`);
    for (const p of r.problems) console.log(`         ${p}`);
  }
  for (const page of ['charter.md', 'bramble.md']) if (!process.argv[2] && !existsSync(join(root, 'world', page))) { bad.push({ file: page, what: 'other', name: page, problems: ['missing'] }); console.log(`Not yet  world/${page} is missing.`); }
  console.log(bad.length ? `\n${bad.length === 1 ? 'One file needs' : `${bad.length} files need`} another look.` : `\n${reports.length === 1 ? 'It reads and it fits.' : `All ${reports.length} read and fit.`}`);
  process.exit(bad.length ? 1 : 0);
}
