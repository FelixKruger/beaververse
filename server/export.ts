// Writes the town as one readable file that anyone can keep, read, or start their own town from.
//   node server/export.ts [world/town.json]
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ledgerOf, writeTown } from '../shared/room.ts';
import type { World } from '../shared/room.ts';
import { sqliteStore } from './store.ts';

/** Indented, but with short lists of numbers kept on one line so a log still looks like a log. */
export const townText = (world: World, now: number): string =>
  `${JSON.stringify(writeTown(world, now), null, 1).replace(/\[\n\s+(-?[\d.]+(?:,\n\s+-?[\d.]+)*)\n\s+\]/g, (_, list: string) => `[${list.replace(/\s+/g, ' ')}]`)}\n`;

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const db = join(resolve(process.env.DATA_DIR ?? join(import.meta.dirname, '../data')), 'town.db'), out = resolve(process.argv[2] ?? join(import.meta.dirname, '../world/town.json'));
  if (!existsSync(db)) { console.error(`There is no town at ${db}. Set DATA_DIR to where it is kept.`); process.exit(1); }
  const store = sqliteStore(db), { world } = ledgerOf(store), text = townText(world, Date.now());
  store.close();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(`${out}.new`, text);
  renameSync(`${out}.new`, out);
  console.log(`${out}\nring ${world.ring}, ${world.rim.length} logs on the rim, ${world.bands.length} rings up the tree`);
}
