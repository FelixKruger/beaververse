import type { DeskState } from '../../shared/desk.ts';
import { quietDay } from '../../shared/pulse.ts';
import { OPEN_TOWN, REASONS } from '../../shared/ruling.ts';
import type { Thing } from '../../shared/thing.ts';

const lantern: Thing = {
  v: 1, kind: 'thing', name: 'A seat for the rain', habits: [], parts: [
    { s: 'block', p: [0, .45, 0], z: [1.22, .13, .56], c: '#c28650', m: 'wood' },
    { s: 'block', p: [-.43, .21, 0], z: [.12, .42, .45], r: [0, 0, -9], c: '#77492f', m: 'wood' },
    { s: 'block', p: [.43, .21, 0], z: [.12, .42, .45], r: [0, 0, 9], c: '#77492f', m: 'wood' },
    { s: 'block', p: [0, .73, -.23], z: [1.22, .49, .1], r: [-13, 0, 1], c: '#ab6943', m: 'wood' },
    { s: 'rod', p: [0, .17, -.11], z: [.91, .087, .087], c: '#975c35', m: 'wood' },
    { s: 'rod', p: [-.42, .65, .15], z: [.082, .32, .082], r: [-4, 0, 5], c: '#8f5b3b', m: 'wood' },
    { s: 'cup', p: [-.42, .84, .15], z: [.27, .16, .27], c: '#648e83', m: 'clay' },
    { s: 'ball', p: [-.42, .84, .15], z: [.16, .05, .16], c: '#83a9b3', m: 'glow' },
    { s: 'leaf', p: [.29, .54, .1], z: [.26, .38, .05], r: [88, 3, -16], c: '#a0a658', m: 'leaf' },
  ],
};
export function exampleDesk(): DeskState {
  const at = Date.UTC(2026, 6, 3, 11);
  return {
    lake: [{ id: 'example-isle', name: 'Mostly mushrooms', maker: 'Sunny Kettle', hidden: false, reported: false }, { id: 'example-isle-2', name: 'Rain goes home', maker: 'Copper Reed', hidden: false, reported: false }],
    together: { theme: 'sounds', have: 2, makers: 2, because: 'Because 6 beavers want something like it.', owner: false, finished: [{ theme: 'seats', makers: 3, at }, { theme: 'lights', makers: 2, at: at - 86_400_000 }], wanted: { sounds: 6, houses: 3, water: 1 } },
    here: 3, standing: 8, chat: { written: 0, refused: 0, cards: [] }, switches: { ...OPEN_TOWN }, reports: [], waitingCount: 2, historyBefore: null,
    day: {
      ...quietDay(), visits: 48, phones: 29, returning: 11, together: 14, peak: 4, minutes: [7, 14, 11, 6],
      steps: { came: 48, 'reached-pond': 37, 'first-slap': 32, 'first-jump': 30, 'chewed-log': 14, 'set-log': 9, 'hung-wish': 5 },
      stood: { '0,0': 35, '-1,0': 41, '-3,-1': 16, '1,-1': 12, '-2,4': 6 },
      left: { '0,1': 9, '-1,0': 3, '1,-1': 2, '-2,4': 1 },
    },
    waiting: [
      { id: 'example-seat', target: 'piece', title: lantern.name, maker: 'Copper Reed', because: REASONS.continuation, spot: 'willow-bank', stamp: 'example-r1', thing: lantern },
      { id: 'example-wish', target: 'wish', title: 'A tiny house for the wind', maker: 'Wobbly Moth', because: REASONS.desk, stamp: 'example-r2' },
    ],
    decisions: [
      { title: 'The moss bell', reversible: true, ruling: { id: 'example-bell', stamp: 'example-r3', at, target: 'piece', who: 'architect', reason: 'fits', choice: 'yes', because: REASONS.fits }, step: 'made-thing', result: { before: { visits: 75, rate: 19 }, after: { visits: 83, rate: 27 } } },
      { title: 'A very bright hat', reversible: true, ruling: { id: 'example-hat', stamp: 'example-r4', at: at - 1000, target: 'piece', who: 'architect', reason: 'reported', choice: 'no', because: REASONS.reported } },
      { title: 'A little bridge for frogs', reversible: true, ruling: { id: 'example-frogs', stamp: 'example-r5', at: at - 1500, target: 'wish', who: 'architect', reason: 'small', choice: 'small', because: REASONS.small }, step: 'hung-wish', result: null },
    ],
    wishes: [{ text: 'A little bridge for frogs', paws: 7, small: true, priority: true }, { text: 'A wheel that rings when it rains', paws: 3, small: true, priority: false }],
    words: [['pergola', 6], ['terrarium', 4], ['windlass', 3]],
  };
}
