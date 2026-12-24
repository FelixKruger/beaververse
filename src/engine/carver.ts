import { sculptOpeningSound, sculptTape } from '../play/sound.ts';
import { finish } from './slices.ts';
import { sculptRipple } from './water.ts';
import { sculptDetail } from './uniforms.ts';

import { sculptBeaver } from '../play/beaver.ts';
import { sculptTownLand } from '../town/wild.ts';
import type { BufferGeometry } from 'three';
import { pack } from './ready.ts';
import type { Job } from './ready.ts';
import { sculptTrunk } from '../town/almost.ts';
import { sculptElder, sculptHeron } from '../town/village.ts';
import { sculptPlonk } from '../play/plonk.ts';

/** What is only wanted once somebody is out there is fetched then. */
async function carve(name: string, args: number[]): Promise<BufferGeometry> {
  const [what, which = '', n] = name.split('/');
  if (what === 'tape') return sculptTape(which, Number(n), args[0] === 1, args[1]);
  if (what === 'place') return (await import('../wilds/patches/index.ts')).carvePlace(which);
  if (what === 'home') return (await import('../home/pieces.ts')).pieceShape(which as Parameters<typeof import('../home/pieces.ts').pieceShape>[0], args[0]!);
  if (what === 'hill') return finish((await import('../wilds/hill/hill.ts')).hillShape(which === 'far', args[0] === 1));
  if (what === 'palm') return (await import('../nest/palm-shape.ts')).sculptPalm(args[0] === 1);
  if (name.startsWith('valley-')) return (await import('../wilds/relief.ts')).sculptValley(args[0]!, args[1]!);
  return CARVE[name]!(...args);
}
const CARVE: Record<string, (...a: number[]) => BufferGeometry> = {
  'opening-sound': () => sculptOpeningSound(),
  detail: () => sculptDetail(),
  ripple: () => sculptRipple(),
  'beaver-low': () => sculptBeaver('low'),
  'beaver-high': () => sculptBeaver('high'),
  'town-land': () => sculptTownLand(),
  trunk: (cell, bite) => sculptTrunk(cell!, bite),
  'elder-west': (cell) => sculptElder('west', cell!),
  'elder-east': (cell) => sculptElder('east', cell!),
  heron: (cell) => sculptHeron(cell!),
  plonk: (fine) => sculptPlonk(fine === 1),
};
addEventListener('message', async (e: MessageEvent<Job>) => {
  const { name, args } = e.data;
  try {
    const [shape,move]=pack(await carve(name, args));
    postMessage({name,shape},{transfer:move});
  } catch (err) { console.warn('carving failed', name, err); postMessage({ name, shape: null }); }
});
