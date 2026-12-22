// For whoever looks after the town: see what is waiting or was reported, and decide. Safe to use while the town is open.
//   node server/steward.ts                       everything that needs a look
//   node server/steward.ts show|ok|hide|back ID  read a piece, let it stand, put it away, or bring an older version back
//   node server/steward.ts wish ID built|not-this-time ["a note to them"]
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ledgerOf, pieceById } from '../shared/room.ts';
import type { Piece } from '../shared/room.ts';
import { sqliteStore } from './store.ts';

const db = join(resolve(process.env.DATA_DIR ?? join(import.meta.dirname, '../data')), 'town.db'), [what = 'list', id = '', ...rest] = process.argv.slice(2);
const stop = (why: string): never => { console.error(why); process.exit(1); };
if (!existsSync(db)) stop(`There is no town at ${db}. Set DATA_DIR to where it is kept.`);
const store = sqliteStore(db), ledger = ledgerOf(store), { world } = ledger, at = Date.now();
const line = (p: Piece) => `${p.id}  ${p.spot.padEnd(14)} "${p.thing.name}"  ${world.verdicts[p.id] ?? p.state}  reported by ${world.reports[p.id]?.length ?? 0}`;

if (what === 'list') {
  const look = Object.values(world.pieces).flat().filter((p) => world.verdicts[p.id] !== 'undone' && ((p.state === 'waiting' && !world.verdicts[p.id]) || (world.reports[p.id] && world.verdicts[p.id] !== 'cleared'))), wishes = world.wishes.filter((w) => w.state === 'waiting' || w.state === 'building');
  console.log(look.length ? look.map(line).join('\n') : 'Nothing is waiting for a look.');
  if (wishes.length) console.log(`\nWishes\n${wishes.map((w) => `${w.id}  ${(w.spot ?? 'anywhere').padEnd(14)} ${w.state}  ${JSON.stringify(w.text)}`).join('\n')}`);
} else if (what === 'wish') {
  const state = rest[0];
  if (!world.wishes.some((w) => w.id === id)) stop('There is no wish with that id.');
  if (state !== 'built' && state !== 'not-this-time') stop('Say built or not-this-time.');
  else ledger.record({ k: 'wish-is', at, id, state, ...(rest[1] ? { note: rest[1].slice(0, 240) } : {}) });
  console.log('Done. They will hear about it.');
} else {
  const piece = pieceById(world, id) ?? stop('There is nothing with that id.');
  if (what === 'show') console.log(line(piece), `\n${JSON.stringify(piece.thing, null, 1)}`);
  else if (what === 'ok' || what === 'hide') ledger.record({ k: 'review', at, id, ok: what === 'ok' });
  else if (what === 'back') ledger.record({ k: 'back', at, id });
  else stop('Say list, show, ok, hide, back or wish.');
  if (what !== 'show') console.log(line(piece));
}
store.close();
