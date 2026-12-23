// What an AI may suggest for an island, laid over what already stands there. The page that shows it and the town that keeps it use the same few lines.
import { readIsle } from './isle.ts';
import type { Isle, Placed } from './isle.ts';

type Fields = Record<string, unknown>;
const fields = (v: unknown): Fields => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Fields) : {});
/** The parts of an island an AI may suggest. The door is its person's, and so is the digging. */
export const SUGGESTS = ['name', 'land', 'sky', 'air', 'falls', 'water', 'trees', 'keep', 'things'] as const satisfies readonly (keyof Isle)[];

/** Nothing that stands there is ever lost: things are added, and one with an id that is already there takes that one's place. */
export function layOver(mine: Isle, idea: unknown): Isle | null {
  const part = fields(idea), next: Fields = { ...mine };
  for (const key of SUGGESTS) {
    const given = part[key];
    if (given === undefined) continue;
    if (key === 'things') {
      const list = (Array.isArray(given) ? given : []).map(fields) as unknown as Placed[], ids = new Set(mine.things.map((t) => t.id)), by = new Map(list.map((t) => [String(t.id), t]));
      next.things = [...mine.things.map((t) => (by.has(t.id) ? { ...t, ...by.get(t.id) } : t)), ...list.filter((t) => !ids.has(String(t.id)))];
    } else if (key === 'keep') next.keep = [...mine.keep, ...(Array.isArray(given) ? given : [])].filter((k, i, all) => all.findIndex((q) => JSON.stringify(q) === JSON.stringify(k)) === i);
    else next[key] = given && typeof given === 'object' ? { ...fields(mine[key]), ...fields(given) } : given;
  }
  const isle = readIsle({ ...next, v: 1, door: mine.door });
  // The reader leaves out what it cannot carry. If that was something of theirs, the whole idea is turned down instead.
  return isle && mine.things.every((t) => isle.things.some((q) => q.id === t.id)) ? isle : null;
}
