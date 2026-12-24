// Hats for beavers. A new one is one line in shared/hats.ts.
import type { Beaver } from './beaver.ts';
import { buildThing } from '../make/build.ts';
import { HATS } from '../../shared/hats.ts';
import { HAT_SHAPES } from '../../shared/hat-shapes.ts';

export { HATS };

type View = ReturnType<typeof buildThing>;
const worn = new Map<Beaver, { id: string; view: View }>();

/** Put a hat on, change it, or take it off with null. A hat this page does not know is simply not drawn. */
export function wear(beaver: Beaver, id: string | null): void {
  const now = worn.get(beaver);
  if (now?.id === id) return;
  if (now) { now.view.group.removeFromParent(); now.view.dispose(); worn.delete(beaver); }
  const hat = HATS.find((h) => h.id === id), drawn = hat && HAT_SHAPES[hat.id];
  if (!hat || !drawn) return;
  const view = buildThing(drawn);

  view.group.scale.setScalar(0.66);
  beaver.crown.add(view.group);
  worn.set(beaver, { id: hat.id, view });
}
/** Propellers turn and candles flicker. */
export function tickHats(dt: number, beat: number): void { for (const [b, { view }] of worn) if (b.group.visible) view.update(dt, beat); }
