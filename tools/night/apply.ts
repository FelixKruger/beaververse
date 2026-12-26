// Stands the winners of a night in town, or takes them back. No model is involved in either.
//   node tools/night/apply.ts 2026-12-24            put up what passed and is not up yet
//   node tools/night/apply.ts 2026-12-24 --undo     take the whole night back
//   node tools/night/apply.ts 2026-12-24 --undo 2026-12-24-1    take back one item
//   add --town <file.json> or --nights <folder> if yours live somewhere else
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gate, spotCalled } from './gates.ts';
import { NIGHTS, hasNight, readNight, root, writeNight } from './record.ts';
import type { Item, Night } from './record.ts';
import { openSource } from './source.ts';
import type { Source } from './source.ts';

/** Checks everything again from what was written down, because the record is what people will trust later. */
export async function applyItem(item: Item, source: Source): Promise<string> {
  if (item.placed || item.undone || item.chosen === null) return item.note;
  const won = item.made[item.chosen], spot = spotCalled(item.spot), standing = await source.standing();
  const again = won && spot ? gate(won.thing, spot, standing.map((s) => s.thing)) : null;
  const no = !won || !spot ? 'The record does not say what won, or where.'
    : won.verdict?.says !== 'pass' ? 'The reviewer did not pass it.'
    : won.refused.length || !again?.thing || again.why.length ? `It does not get through the checks any more: ${[...won.refused, ...(again?.why ?? [])].join(' ')}`
    : standing.some((s) => s.spot === spot.id) ? 'Somebody filled that spot first. Their thing stays.' : null;
  if (no) { item.note = no; return no; }
  item.placed = await source.place(spot!.id, again!.thing!, item.wish.id);
  item.note = `"${again!.thing!.name}" is standing at ${spot!.id}.`;
  await source.settle(item.wish.id, 'built', item.note);
  return item.note;
}

export async function undo(night: Night, source: Source, only?: string): Promise<string[]> {
  const said: string[] = [];
  for (const item of night.runs.flatMap((r) => r.items)) {
    if ((only && item.id !== only) || !item.placed || item.undone) continue;
    const was = await source.takeBack(item.placed);
    item.undone = new Date().toISOString();
    item.note = was ? 'It stood for a while, then a person took it back down.' : 'It was already gone when somebody came to take it down.';
    await source.settle(item.wish.id, 'not-this-time', item.note);
    said.push(`${item.id}: ${item.note}`);
  }
  return said;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { undo: { type: 'boolean' }, town: { type: 'string' }, nights: { type: 'string' } } });
  const [date = '', only] = positionals, dir = values.nights ? resolve(root, values.nights) : NIGHTS;
  if (!hasNight(dir, date)) { console.error(`There is no night written down for "${date}".`); process.exit(1); }
  const night = readNight(dir, date), source = await openSource(values.town);
  const said = values.undo ? await undo(night, source, only) : [];
  // One at a time, because two winners may want the same spot.
  if (!values.undo) for (const item of night.runs.filter((r) => r.how === 'real').flatMap((r) => r.items)) {
    if (item.chosen !== null && !item.placed && !item.undone && (!only || item.id === only)) said.push(`${item.id}: ${await applyItem(item, source)}`);
  }
  writeNight(dir, night);
  console.log(said.join('\n') || (values.undo ? 'Nothing to take back.' : 'Nothing waiting to go up.'));
}
