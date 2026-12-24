// The few quests whose place has a will of its own: a swarm that races, a table on a creek, a moose, a breath out of a cave. Each is one small class here,
// and only gets to say something about its own place. Everything else is judged by the ordinary steps.
import { LOG_END, LOG_TOP, SOONEST } from './long-log.ts';
import type { P3 } from './plan.ts';
import type { Prop, PropState } from './props.ts';
import { gap } from './quest.ts';
import type { Did, Quest } from './quest.ts';
import type { Quests, Watcher } from './quest-room.ts';

export interface Visit {
  /** Undefined: not my business. Otherwise the answer, as in `Quests.act`. */
  act?(w: Watcher, m: Record<string, unknown>, now: number): string | null | undefined;
  moved?(w: Watcher, dt: number, now: number, fell: number): void;
  did?(w: Watcher, did: Did, now: number): void;
  /** True when it has dealt with what came down. */
  landed?(p: Prop, was: Extract<PropState, { s: 'go' }>, now: number): boolean;
  after?(w: Watcher, quest: Quest, step: number, now: number): void;
  left?(w: Watcher, now: number): void;
  tick?(now: number): void;
}
/** A log ridden from the top of Red Creek to the hole in the Old Dam is a log in the dam, for good. Three a day, so that nobody closes it alone. */
class LongLog implements Visit {
  private readonly all: Quests;
  private readonly since = new Map<string, number>();
  constructor(all: Quests) { this.all = all; }
  act(w: Watcher, m: Record<string, unknown>, now: number): string | null | undefined {
    if (m.do !== 'log') return undefined;
    if (m.end !== true) { if (gap(w.at, LOG_TOP) > 16) return 'The log waits at the top of Red Creek.'; this.since.set(w.id, now); return null; }
    const from = this.since.get(w.id);
    if (from === undefined || now - from < SOONEST || gap(w.at, LOG_END) > 22) return null;
    this.since.delete(w.id);
    const { dam } = this.all.world, day = Math.floor(now / 86_400_000), n = w.log.logs?.day === day ? w.log.logs.n : 0;
    if (dam.length < DAM_SIZE && n < A_DAY) {
      dam.push({ by: w.id, name: w.name, at: now }); w.log.logs = { day, n: n + 1 }; w.dirty = true;
      if (dam.length === DAM_SIZE) { this.all.world.lake = now; this.all.all({ k: 'scene', what: 'lake', at: now, name: w.name }); }
      this.all.changed();
    }
    this.all.rode(w, 'long-log', now);
    return null;
  }
  left(w: Watcher): void { this.since.delete(w.id); }
}
const DAM_SIZE = 52, A_DAY = 3;
export const VISITS: (new (all: Quests) => Visit)[] = [LongLog];
export type { P3 };
