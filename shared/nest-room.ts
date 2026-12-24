// What the room allows at the nest. Only somebody who really stands there has a paw in the valley, and only a breath somebody took carries anybody.
import { atNest, BREATH, breathLift, HOLLOW, inReach, LANDING, PERCH } from './nest.ts';
import type { Breath } from './nest.ts';
import { clamp } from './noise.ts';
import type { P3 } from './plan.ts';
import type { Mode, ToYou } from './protocol.ts';

type Who = { id: string; at: Readonly<P3>; mode: Mode; place?: string | null };
type Said = Record<string, unknown>;
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : null);

export class NestRoom {
  private readonly breaths: (Breath & { since: number })[] = [];
  private readonly in = new Set<string>();
  private readonly everyone: (m: ToYou, but?: string) => void;
  constructor(everyone: (m: ToYou, but?: string) => void) { this.everyone = everyone; }

  /** A paw goes in, moves, or comes out again. */
  reach(who: Who, m: Said): string | null {
    if (m.x === undefined) { this.leave(who.id); return null; }
    // Not there, or not there yet: then nothing happens, and nobody has to be told.
    if (who.place || !atNest(...who.at)) return null;
    const x = num(m.x, -360, 360), z = num(m.z, -140, 700), press = num(m.press, 0, 1), puff = num(m.puff, -1, 1), lean = num(m.lean, 0, 1);
    if (x === null || z === null || press === null || puff === null || lean === null || !inReach(x, z)) return null;
    this.in.add(who.id);
    this.everyone({ t: 'reach', id: who.id, x, z, press, puff, lean });
    return null;
  }
  /** Gone from the nest, for whatever reason. */
  leave(id: string): void { if (this.in.delete(id)) this.everyone({ t: 'reach', id }); }

  gust(who: Who, m: Said, now: number): string | null {
    if (who.place || !atNest(...who.at)) return null;
    const a = num(m.a, -4, 4), power = num(m.power, 0.1, 1), far = (PERCH.to + 1) * 400;
    const x = num(m.x, -far, far), z = num(m.z, 310 - far, 310 + far);
    if (a === null || power === null || x === null || z === null) return null;
    this.breaths.push({ x, z, a, t: 0, power, since: now });
    if (this.breaths.length > 6) this.breaths.shift();
    this.everyone({ t: 'gust', by: who.id, x, z, a, power });
    return null;
  }
  /** Is there a breath under a leaf at this place right now? Half a second of grace for the way through the wires. */
  lifts(x: number, z: number, now: number): boolean {
    while (this.breaths[0] && now - this.breaths[0].since > (BREATH.lasts + 6) * 1000) this.breaths.shift();
    return this.breaths.some((b) => [-0.5, 0, 0.5].some((late) => breathLift({ ...b, t: (now - b.since) / 1000 + late }, x, z) > 0.2));
  }
  /** Ways that lead up here and down again without a step in between: the end of the thread, and a jump into the valley. */
  shortcut(from: Readonly<P3>, was: Mode, to: Readonly<P3>, mode: Mode): boolean {
    if (atNest(...from) && to[1] > 110) return true;
    return (was === 'hook' || mode === 'hook') && Math.hypot(to[0] - LANDING[0], to[2] - LANDING[2]) < HOLLOW + 1.4 && Math.abs(to[1] - LANDING[1]) < 2.5;
  }
}
