// Where wishes come from and where finished things go. The night only ever talks to the town through this.
//
// Two towns are known here: the live one, a SQLite file that the server keeps open and rereads by itself, and a plain
// JSON file for tests and strangers. Anything else can be a module with `export function openSource(): Source`.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sqliteStore } from '../../server/store.ts';
import type { Wish } from '../../shared/protocol.ts';
import { NIGHT, ledgerOf, newId } from '../../shared/room.ts';
import type { Ledger, World } from '../../shared/room.ts';
import type { Thing } from '../../shared/thing.ts';

export interface Waiting {
  id: string;
  text: string;
  spot: string | null;
  /** The same for the same person, and nothing else. It is used to share the night fairly and is never written down. */
  by: string;
  at: number;
  /** False when the town promised to keep the words to itself. They then stay out of the night's public diary. */
  open: boolean;
}
export interface Standing { id: string; spot: string; thing: Thing }

export interface Source {
  /** Wishes nobody has built yet, in any order. */
  waiting(): Promise<Waiting[]>;
  /** Everything standing in an open spot right now. */
  standing(): Promise<Standing[]>;
  /** Stand a finished thing in an open spot. Returns the id to take it back by. Refuses if the spot is taken. */
  place(spot: string, thing: Thing, wish: string): Promise<string>;
  /** Take back one thing the night placed. False when it was already gone. */
  takeBack(id: string): Promise<boolean>;
  /** Tell whoever wished what became of it. */
  settle(wish: string, state: Wish['state'], note: string): Promise<void>;
}

interface TownFile { wishes: Wish[]; things: (Standing & { from: string })[] }

export function fileSource(path: string): Source {
  const read = (): TownFile => {
    const raw = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Partial<TownFile>) : {};
    return { wishes: raw.wishes ?? [], things: raw.things ?? [] };
  };
  const write = (t: TownFile) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(`${path}.new`, `${JSON.stringify(t, null, 2)}\n`);
    renameSync(`${path}.new`, path);
  };
  return {
    async waiting() { return read().wishes.filter((w) => (w.state ?? 'waiting') === 'waiting').map(({ id, text, spot, by, at }) => ({ id, text, spot: spot ?? null, by, at, open: true })); },
    async standing() { return read().things.map(({ id, spot, thing }) => ({ id, spot, thing })); },
    async place(spot, thing, wish) {
      const t = read();
      if (t.things.some((q) => q.spot === spot)) throw new Error(`Something already stands at ${spot}.`);
      const id = `night-${wish}`;
      t.things.push({ id, spot, thing, from: wish });
      write(t);
      return id;
    },
    async takeBack(id) {
      const t = read(), left = t.things.filter((q) => q.id !== id);
      if (left.length === t.things.length) return false;
      write({ ...t, things: left });
      return true;
    },
    async settle(wish, state, note) {
      const t = read(), w = t.wishes.find((q) => q.id === wish);
      if (!w) return;
      w.state = state; w.note = note;
      write(t);
    },
  };
}

/** Opens the town afresh for every question, because people go on playing while the night works. */
export function townSource(path: string): Source {
  const now = () => Date.now();
  const inTown = async <T>(ask: (ledger: Ledger) => T): Promise<T> => { const store = sqliteStore(path); try { return ask(ledgerOf(store)); } finally { store.close(); } };
  const up = ({ pieces, verdicts }: World, spot: string) => pieces[spot]?.findLast((p) => p.state === 'shown' && !['undone', 'hidden'].includes(verdicts[p.id] ?? ''));
  return {
    // In town only the person who wished can read a wish, and friends' rooms keep theirs to themselves entirely.
    waiting: () => inTown(({ world }) => world.wishes.filter((w) => w.state === 'waiting' && w.room === null).map(({ id, text, spot, by, at }) => ({ id, text, spot, by, at, open: false }))),
    standing: () => inTown(({ world }) => Object.keys(world.pieces).flatMap((spot) => { const p = up(world, spot); return p ? [{ id: p.id, spot, thing: p.thing }] : []; })),
    place: (spot, thing, wish) => inTown((ledger) => {
      const { world } = ledger, by = world.wishes.find((w) => w.id === wish)?.by, id = newId('t');
      if (up(world, spot)) throw new Error(`Something already stands at ${spot}.`);
      // Signed by the night shift, so nobody takes it for a person's work. The wisher's mark is the first ring: the idea was theirs.
      ledger.record({ k: 'piece', at: now(), piece: { id, spot, thing, by: NIGHT, mark: 0, at: now(), rings: by ? [{ by, mark: world.people[by]?.mark ?? 0 }] : [], state: 'shown', room: null } });
      return id;
    }),
    takeBack: (id) => inTown((ledger) => {
      const { pieces, verdicts } = ledger.world, there = Object.values(pieces).flat().some((p) => p.id === id && p.by === NIGHT) && verdicts[id] !== 'undone';
      if (there) ledger.record({ k: 'undo', at: now(), by: NIGHT, id });
      return there;
    }),
    settle: (wish, state, note) => inTown((ledger) => ledger.record({ k: 'wish-is', at: now(), id: wish, state, note, by: NIGHT })),
  };
}

const root = resolve(import.meta.dirname, '../..');

/** A .db, .json or .ts file. With none given: the live town if this computer has one, or else data/night.json. */
export async function openSource(from?: string): Promise<Source> {
  const live = join(resolve(process.env.DATA_DIR ?? join(root, 'data')), 'town.db'), at = from ? resolve(root, from) : existsSync(live) ? live : join(root, 'data/night.json');
  if (from && !at.endsWith('.json') && !existsSync(at)) throw new Error(`There is no town at ${at}.`);
  if (at.endsWith('.ts')) return ((await import(pathToFileURL(at).href)) as { openSource(): Source | Promise<Source> }).openSource();
  return at.endsWith('.json') ? fileSource(at) : townSource(at);
}
