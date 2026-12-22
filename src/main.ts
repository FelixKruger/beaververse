import { sculptOpeningSound, useOpeningSound } from './play/sound.ts';
import { buildFlumeSteps } from './town/flume.ts';
import { sliced } from './engine/slices.ts';
import { carveAhead, ready } from './engine/ready.ts';
import { sculptBeaver, useBeaverShape } from './play/beaver.ts';
import { tier } from './engine/quality.ts';
import { Game } from './game/game.ts';

const canvas = document.getElementById('world') as HTMLCanvasElement, root = document.getElementById('ui') as HTMLElement;
const bodies = carveAhead([{name:'opening-sound',args:[]},{name:'detail',args:[]},{name:'beaver-low',args:[]}, ...(tier === 'high' ? [{name:'beaver-high',args:[]}] : [])]);
const early = (window as unknown as {__early?:{progress:number}}).__early;
const progress = (value:number) => { if(early) early.progress = Math.max(early.progress,value); document.getElementById('grip')?.style.setProperty('--charge',String(value)); };
progress(0.02);
for(const detail of tier === 'high' ? ['low','high'] as const : ['low'] as const) {
  await bodies.get(`beaver-${detail}`);
  progress(detail === 'low' ? 0.06 : 0.1);
  useBeaverShape(detail, ready(`beaver-${detail}`, () => sculptBeaver(detail)));
}
await bodies.get('detail');
progress(0.12);
const flume = await sliced(buildFlumeSteps());
await bodies.get('opening-sound');
useOpeningSound(ready('opening-sound', sculptOpeningSound));
progress(0.18);
const game = new Game(canvas, root, flume);
// For screenshots, tests and the curious.
Object.assign(window, { beaver: game });
