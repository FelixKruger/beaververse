// Every word of One Leak Too Many that a person reads. Plain first: what is it, what can I do, what happens then.
import type { LeftOpen } from '../../shared/leak-room.ts';

export const LEAK_WORDS = {
  name: 'One Leak Too Many',
  bell: 'The Dusk Bell rings and the dam starts to sing. Plug a leak or sit on one.',
  pulled: (who: string) => `${who} pulled the plug, and the dam is leaking. Plug a leak or sit on one.`,
  pulledMine: 'Now the dam is leaking. Sit on a hole, or put a log in.',
  going: 'The dam is leaking right now. Your light knows the way.',
  goal: 'Hold every hole but one for eight beats. The lamps count.',

  plug: { text: 'A big plug in the foot of the dam. Pull it, and the dam springs leaks for everybody to stop.', small: 'It takes a few minutes. Alone, Old Plonk helps.', pull: 'Pull it', rest: (n: number) => `The plug. The dam needs a rest. You can pull it again in ${n === 1 ? 'a minute' : `${n} minutes`}.` },
  hole: { text: 'Cold water, and lots of it. Something has to go in.', sit: 'Sit on it', log: 'Put my log in', hat: 'Put my hat on it', up: 'Get up', taken: 'This one is stopped.' },
  spare: { text: 'Spare logs. One that fits stays in the hole for good, and you are free again.', small: 'As it is, it fits a wide hole. Chewed thinner, it fits a slimmer one.', chew: 'Chew a log' },
  stand: 'Stand in front of the open hole. It goes off in a moment.',

  sitting: ['Cold water hits your tail. The note muffles and climbs.', 'Holding back half the pond with your seat. Do not sneeze.', 'The wood hums under you like a damp banjo.', 'Water found your pocket. Still, the hole shut up.', 'Two other holes just got louder because you sat on this one.'],
  fat: 'Too fat for this hole. Chew it thinner, or find a wider hole.', thin: 'Too thin for this hole. It needs a fatter log, or a slimmer hole.', fits: 'It fits. That one stays shut.', hat: 'Your hat holds for four beats.',
  joined: 'Another beaver touched the dam. A fresh leak pops open.', left: 'Somebody left. A cork pops into their hole.',

  chord: 'Eight beats held! Now everything comes out of the last hole.', together: 'Two stretches at once! The whole dam rings.',
  plonkFlies: 'There goes Old Plonk. Stand in front of the hole, and you are next.', next: 'The hole is still blowing. Stand in front of it, and you are next.', splash: 'Right across town. Somebody is already lining up for a go.',
  open: 'One leak stays open. We like it that way.', flood: 'Too many leaks! The square is ankle deep for an hour. The ducks moved in.', quiet: 'Nobody came, so the dam shut itself again.',
  waterfall: (left: LeftOpen) => `A waterfall, left open by ${list(left)}. It stays until the next time the dam leaks.`,

  /** Three to seven lines on the plank beside the waterfall. */
  plank: (left: LeftOpen): string[] => {
    const lines = ['Left open by', ...left.names];
    if (!left.names.length) return ['Left open by', 'somebody who', 'has moved on'];
    if (left.plonk) lines.push('and Old Plonk (wooden)');
    if (left.more) lines.push(`and ${left.more} more`);
    return lines;
  },
  plonk: {
    name: 'Old Plonk',
    views: ['Wedged tight. Good thing I am oak and do not wrinkle.', 'You took the quiet hole. This one whistles straight through my ear.', 'Eight beats feels longer with wooden knees.', 'For a log, I do a lot of the plumbing in this town.', 'Hold yours. When this one blows, aim me at the bell.'],
    first: 'I will take this one. Sit on the other.', soon: 'Something is coming. From behind.',
  },
};
function list({ names, more, plonk }: LeftOpen): string {
  const all = [...names, ...(plonk ? ['Old Plonk'] : []), ...(more ? [`${more} more`] : [])];
  return all.length ? all.length === 1 ? all[0]! : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : 'somebody who has moved on';
}
