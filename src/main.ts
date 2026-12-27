// The first two workers cut the opening pieces, then carry on with the town.
import { sculptOpeningSound, useOpeningSound } from './play/sound.ts';
import { buildFlumeSteps } from './town/flume.ts';
import { inTurn, sliced } from './engine/slices.ts';
import { Stage } from './engine/stage.ts';
import { makeRolls } from './ui/cut.ts';
import { carveAhead, ready } from './engine/ready.ts';
import { sculptBeaver, useBeaverShape } from './play/beaver.ts';
import { tier } from './engine/quality.ts';
import { TOWN_CUTS } from './game/town.ts';
import { Game } from './game/game.ts';

const canvas = document.getElementById('world') as HTMLCanvasElement, root = document.getElementById('ui') as HTMLElement;
const cuts = carveAhead([
  { name: 'opening-sound', args: [] }, { name: 'detail', args: [] }, { name: 'ripple', args: [] }, { name: 'beaver-low', args: [] },
  ...(tier === 'high' ? [{ name: 'beaver-high', args: [] }] : []), ...TOWN_CUTS,
]);
const early = (window as unknown as {__early?:{progress:number}}).__early;
const progress = (value:number) => { if(early) early.progress = Math.max(early.progress,value); document.getElementById('grip')?.style.setProperty('--charge',String(value)); };
progress(0.02);
for(const detail of tier === 'high' ? ['low','high'] as const : ['low'] as const) {
  await cuts.get(`beaver-${detail}`);
  progress(detail === 'low' ? 0.06 : 0.1);
  useBeaverShape(detail, ready(`beaver-${detail}`, () => sculptBeaver(detail)));
}
await cuts.get('detail');
await cuts.get('ripple');
progress(0.12);
const flume = await sliced(buildFlumeSteps());
await cuts.get('opening-sound');
await useOpeningSound(ready('opening-sound', sculptOpeningSound));
progress(0.18);
await sliced(makeRolls());
const stage = await inTurn(() => new Stage(canvas));
const game = new Game(canvas, root, flume, cuts, stage);
// For screenshots, tests and the curious.
Object.assign(window, { beaver: game });
