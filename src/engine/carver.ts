import type { BufferGeometry } from 'three';
import { pack } from './ready.ts';
import type { Job } from './ready.ts';
import { sculptTrunk } from '../town/almost.ts';
import { sculptElder, sculptHeron } from '../town/village.ts';
import { sculptPlonk } from '../play/plonk.ts';

const CARVE: Record<string, (...a: number[]) => BufferGeometry> = {
  trunk: (cell, bite) => sculptTrunk(cell!, bite),
  'elder-west': (cell) => sculptElder('west', cell!),
  'elder-east': (cell) => sculptElder('east', cell!),
  heron: (cell) => sculptHeron(cell!),
  plonk: (fine) => sculptPlonk(fine === 1),
};
addEventListener('message', (e: MessageEvent<Job>) => {
  const { name, args } = e.data;
  try { const [shape, move] = pack(CARVE[name]!(...args)); postMessage({ name, shape }, { transfer: move }); } catch (err) { console.warn('carving failed', name, err); postMessage({ name, shape: null }); }
});
