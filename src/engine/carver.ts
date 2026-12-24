import { sculptValley } from '../wilds/relief.ts';
import { sculptOpeningSound } from '../play/sound.ts';
import { sculptDetail } from './uniforms.ts';
import { sculptBeaver } from '../play/beaver.ts';
import { sculptTownLand } from '../town/wild.ts';
import type { BufferGeometry } from 'three';
import { pack } from './ready.ts';
import type { Job } from './ready.ts';
import { sculptTrunk } from '../town/almost.ts';
import { sculptElder, sculptHeron } from '../town/village.ts';
import { sculptPlonk } from '../play/plonk.ts';

const CARVE: Record<string, (...a: number[]) => BufferGeometry> = {
  'opening-sound': () => sculptOpeningSound(),
  detail: () => sculptDetail(),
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
    const geometry = name.startsWith('place/') ? (await import('../wilds/patches/index.ts')).carvePlace(name.slice(6))
      : name.startsWith('valley-') ? sculptValley(args[0], args[1]) : CARVE[name]!(...args);
    const [shape,move]=pack(geometry);
    postMessage({name,shape},{transfer:move});
  } catch (err) { console.warn('carving failed', name, err); postMessage({ name, shape: null }); }
});
