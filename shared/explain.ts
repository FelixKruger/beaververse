// "How does this work?" answered from the thing's own data, so it is true with every model switched off.
import type { Habit, Thing } from './thing.ts';
import type { LogShape } from './log.ts';
import { noteOf } from './log.ts';
import { slotReach } from './pond.ts';

const NOTES = ['C', 'C sharp', 'D', 'D sharp', 'E', 'F', 'F sharp', 'G', 'G sharp', 'A', 'A sharp', 'B'];
export const noteName = (midi: number): string => NOTES[((Math.round(midi) % 12) + 12) % 12]!;

const WHEN: Record<Habit['on'], string> = { wave: 'when a ring crosses the pond', slap: 'when a tail comes down', near: 'when you come close', touch: 'when you touch it', night: 'after dark', always: 'all the time' };
const WHAT: Record<Habit['do'], string> = { note: 'plays a note', glow: 'lights up', hop: 'hops', spin: 'spins', sway: 'sways', spit: 'spits water', puff: 'puffs', open: 'opens' };

export function explainThing(t: Thing): string {
  if (!t.habits.length) return `${t.parts.length} pieces, and it just stands there being itself.`;
  const said = t.habits.map((h) => {
    const wait = h.wait ? `, ${h.wait === 1 ? 'one beat' : `${h.wait} beats`} later,` : '', what = h.do === 'note' && h.n ? `plays ${noteName(h.n)}` : WHAT[h.do];
    return `${WHEN[h.on]}${wait ? wait : ''} it ${what}`;
  });
  const text = said.length > 1 ? `${said.slice(0, -1).join(', ')}, and ${said[said.length - 1]}` : said[0]!;
  return `${text[0]!.toUpperCase()}${text.slice(1)}. ${t.parts.length} pieces in all.`;
}

export function explainLog(log: LogShape, slot: number): string {
  const mid = log.cut.slice(12, 20).reduce((a, b) => a + b, 0) / 8, ends = [...log.cut.slice(2, 7), ...log.cut.slice(25, 30)].reduce((a, b) => a + b, 0) / 10;
  const why = Math.abs(mid - ends) < 5 ? 'Hardly bitten, so it keeps its own voice' : mid < ends ? 'Bitten thin in the middle, so it bends easily and sings low' : 'Bitten near the ends, so it is light and sings high';
  const near = slotReach(slot) / 2;
  return `${why}: ${noteName(noteOf(log.cut))}. A slap from the near stump reaches it on beat ${near}, from the far one on beat ${8 - near}. The log straight across the water always sounds with it.`;
}
