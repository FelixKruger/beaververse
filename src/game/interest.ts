// Everything a beaver can walk up to and do something about.
import type { Vector3 } from 'three';
import type { Choice } from '../ui/contract.ts';

export interface Interest {
  id: string;
  at: Vector3;
  /** How close counts as beside it. */
  r: number;
  /** What an agent or a grey suggestion calls it. */
  kind: string;
  /** Higher wins when several are in reach. */
  weight?: number;
  text: string;
  small?: string;
  choices: Choice[];
  pick(choice: string): void;
}

/** The nearest interest in reach, favouring the one already on show so prompts do not flicker. */
export function nearest(list: Interest[], from: Vector3, current: string | null): Interest | null {
  let best: Interest | null = null, score = Infinity;
  for (const i of list) {
    const d = Math.hypot(i.at.x - from.x, i.at.z - from.z), high = Math.abs(i.at.y - from.y);
    const r = i.id === current ? i.r * 1.25 : i.r;
    if (d > r || high > 2.6) continue;
    const s = d / i.r - (i.weight ?? 0) - (i.id === current ? 0.15 : 0);
    if (s < score) { score = s; best = i; }
  }
  return best;
}
