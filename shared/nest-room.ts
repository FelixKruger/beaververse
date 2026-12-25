// What the room allows at the nest. Only somebody who really stands there has a paw in the valley, and only a breath somebody took carries anybody.
import { atNest, BREATH, breathLift, HOLLOW, inReach, LANDING, PERCH } from './nest.ts';
import type { Breath } from './nest.ts';
import { clamp } from './noise.ts';
import { PALM } from './palm.ts';
import type { PalmAt } from './palm.ts';
import { groundHeight } from './plan.ts';
import type { P3 } from './plan.ts';
import type { Mode, ToYou } from './protocol.ts';

type Who = { id: string; at: Readonly<P3>; mode: Mode; place?: string | null };
type Said = Record<string, unknown>;
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : null);

/** One visit to your own paw, at the longest, in milliseconds. */
const VISIT = 20 * 60_000;
/** Metres a second for a paw that may have somebody in it, twice what an honest one does, and how long a pause can count. After `FRESH` it is a new paw, and may be anywhere. */
const FAST = 60, PAUSE = 500, FRESH = 1500;

export class NestRoom {
  private readonly breaths: (Breath & { since: number })[] = [];
  private readonly in = new Set<string>();
  /** Who has jumped in, and when. Only they are held by their own paw. */
  private readonly jumped = new Map<string, number>();
  private readonly palms = new Map<string, PalmAt>();
  /** Where each open paw last was, also just after it closed. */
  private readonly last = new Map<string, { p: PalmAt; at: number }>();
  private readonly everyone: (m: ToYou, but?: string) => void;
  constructor(everyone: (m: ToYou, but?: string) => void) { this.everyone = everyone; }

  /** A paw goes in, moves, or comes out again. */
  reach(who: Who, m: Said, now: number): string | null {
    if (m.x === undefined) { this.leave(who.id); return null; }
    // Not there, or not there yet: then nothing happens, and nobody has to be told.
    if (who.place || !atNest(...who.at)) return null;
    let x = num(m.x, -360, 360), z = num(m.z, -140, 700); const press = num(m.press, 0, 1), puff = num(m.puff, -1, 1), lean = num(m.lean, 0, 1);
    if (x === null || z === null || press === null || puff === null || lean === null || !inReach(x, z)) return null;
    this.in.add(who.id);
    // With a height it is held out open, and somebody may stand in it.
    const y = m.y === undefined ? null : num(m.y, -30, 260), open = y !== null && y < groundHeight(x, z) + 130 ? this.along(who.id, { x, y, z, yaw: 0 }, now) : null;
    if (open) { this.palms.set(who.id, open); ({ x, z } = open); } else this.palms.delete(who.id);
    this.everyone({ t: 'reach', id: who.id, x, z, press, puff, lean, ...(open ? { y: open.y } : {}) });
    return null;
  }
  /** Towards where it wants to be, no faster than anybody in it could enjoy. */
  private along(id: string, to: PalmAt, now: number): PalmAt {
    const was = this.last.get(id), since = was ? now - was.at : Infinity;
    let p = to;
    if (was && since < (this.palms.has(id) ? Infinity : FRESH)) {
      const dx = to.x - was.p.x, dy = to.y - was.p.y, dz = to.z - was.p.z, far = Math.hypot(dx, dy, dz), most = (FAST * Math.min(PAUSE, Math.max(0, since))) / 1000 + 3;
      if (far > most) { const k = most / far; p = { x: was.p.x + dx * k, y: was.p.y + dy * k, z: was.p.z + dz * k, yaw: to.yaw }; }
    }
    this.last.set(id, { p, at: now });
    return p;
  }
  /** Gone from the nest, for whatever reason. */
  leave(id: string): void { if (this.in.delete(id)) { this.palms.delete(id); this.everyone({ t: 'reach', id }); } }
  /** Asleep, or off to an island: no paw stays behind. */
  away(id: string): void { this.leave(id); this.letGo(id); }
  forget(id: string): void { this.away(id); this.jumped.delete(id); this.last.delete(id); }
  /** Somebody took a step. A paw held out from the nest ends when they are not at the nest, and one's own when one is far from it. */
  stepped(id: string, at: Readonly<P3>): void {
    if (this.in.has(id)) { if (!atNest(...at)) this.leave(id); return; }
    const p = this.palms.get(id);
    if (p && Math.hypot(p.x - at[0], p.z - at[2]) > 130) this.letGo(id);
  }

  /** The paw under somebody who has jumped in. It stays near them, and it is gone when they say so. */
  palm(who: Who, m: Said, now: number): string | null {
    if (m.x === undefined || who.place) { this.letGo(who.id); return null; }
    if (now - (this.jumped.get(who.id) ?? -Infinity) > VISIT) { this.letGo(who.id); return null; }
    const x = num(m.x, -300, 300), z = num(m.z, 40, 620), y = num(m.y, -30, 260), yaw = num(m.yaw, -7, 7);
    if (x === null || y === null || z === null || yaw === null) return null;
    if (Math.hypot(x - who.at[0], z - who.at[2]) > 90 || y > groundHeight(x, z) + 130) return null;
    const p = this.along(who.id, { x, y, z, yaw }, now);
    this.palms.set(who.id, p);
    this.everyone({ t: 'palm', id: who.id, ...p }, who.id);
    return null;
  }
  private letGo(id: string): void { if (this.palms.delete(id)) this.everyone({ t: 'palm', id }, id); }
  /** Is this place in a paw, or in the air it throws people through? And were they in that same paw before? */
  holds(to: Readonly<P3>, from: Readonly<P3> = to): boolean {
    const has = (p: PalmAt, q: Readonly<P3>): boolean => Math.hypot(q[0] - p.x, q[2] - p.z) < PALM.r + 12 && q[1] > p.y - 16 && q[1] < p.y + 150;
    for (const p of this.palms.values()) if (has(p, to) && has(p, from)) return true;
    return false;
  }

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
  shortcut(id: string, now: number, from: Readonly<P3>, was: Mode, to: Readonly<P3>, mode: Mode): boolean {
    if (atNest(...from) && to[1] > 110) { this.jumped.set(id, now); return true; }
    return (was === 'hook' || mode === 'hook') && Math.hypot(to[0] - LANDING[0], to[2] - LANDING[2]) < HOLLOW + 1.4 && Math.abs(to[1] - LANDING[1]) < 2.5;
  }
}
