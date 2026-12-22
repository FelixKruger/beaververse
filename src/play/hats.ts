// Hats for beavers. Each one is drawn from a few words by the same sketch that makes things, so a new hat is one line here.
import type { Beaver } from './beaver.ts';
import { buildThing } from '../make/build.ts';
import { sketch } from '../../shared/sketch.ts';

export const HATS = [
  { id: 'acorns', name: 'Acorn crown', words: 'a crown of acorns' },
  { id: 'propeller', name: 'Propeller', words: 'a propeller hat' },
  { id: 'wizard', name: 'Wizard hat', words: 'a wizard hat with a bird on it' },
  { id: 'cat', name: 'Sleepy cat', words: 'a sleepy cat' },
  { id: 'duck', name: 'Duck in a nest', words: 'a duck in a nest' },
  { id: 'boat', name: 'Little boat', words: 'a boat with a red sail' },
  { id: 'books', name: 'Books', words: 'a stack of books' },
  { id: 'cake', name: 'Birthday cake', words: 'a birthday cake' },
  { id: 'antlers', name: 'Antlers', words: 'a hat with antlers' },
] as const;

type View = ReturnType<typeof buildThing>;
const worn = new Map<Beaver, { id: string; view: View }>();

/** Put a hat on, change it, or take it off with null. A hat this page does not know is simply not drawn. */
export function wear(beaver: Beaver, id: string | null): void {
  const now = worn.get(beaver);
  if (now?.id === id) return;
  if (now) { now.view.group.removeFromParent(); now.view.dispose(); worn.delete(beaver); }
  const hat = HATS.find((h) => h.id === id), drawn = hat && sketch(hat.words, { kind: 'hat', size: 0.55, seed: 11 });
  if (!hat || !drawn) return;
  const view = buildThing(drawn.thing);
  view.group.scale.setScalar(0.66);
  beaver.crown.add(view.group);
  worn.set(beaver, { id: hat.id, view });
}
/** Propellers turn and candles flicker. */
export function tickHats(dt: number, beat: number): void { for (const [b, { view }] of worn) if (b.group.visible) view.update(dt, beat); }
