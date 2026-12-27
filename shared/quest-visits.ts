// The few quests whose place has a will of its own: a swarm that races, a table on a creek, a moose, a breath out of a cave. Each is one small class here,
// and only gets to say something about its own place. Everything else is judged by the ordinary steps.
import { LOG_END, LOG_TOP, SOONEST } from './long-log.ts';
import type { P3 } from './plan.ts';
import { groundHeight } from './plan.ts';
import { arc } from './props.ts';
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
/** A log ridden from the top of Red Creek to the hole in the Old Dam is a log in the dam, for good. Three a day, and nine from one home, so that nobody closes it alone. */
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
    const { world } = this.all, { dam } = world, day = Math.floor(now / 86_400_000), n = w.log.logs?.day === day ? w.log.logs.n : 0;
    // A new beaver is made in a moment, so the home they come from counts too.
    const house = w.host.house?.().slice(0, 12) ?? '', today = world.today?.day === day ? world.today : { day, from: {} as Record<string, number> }, others = today.from[house] ?? 0;
    if (dam.length < DAM_SIZE && n < A_DAY && (!house || others < A_HOUSE)) {
      dam.push(this.all.signed(w, now)); w.log.logs = { day, n: n + 1 }; w.dirty = true;
      if (house) { today.from[house] = others + 1; world.today = today; }
      if (dam.length === DAM_SIZE) { world.lake = now; this.all.all((room) => ({ k: 'scene', what: 'lake', at: now, name: !w.host.room || w.host.room === room ? w.name : 'a beaver' })); }
      this.all.changed();
    }
    this.all.rode(w, 'long-log', now);
    return null;
  }
  left(w: Watcher): void { this.since.delete(w.id); }
}
/** A swarm that likes you. It follows while you walk; when you run, it thinks that it is a race. */
class Bees implements Visit {
  private readonly all: Quests;
  private then = 0;
  private readonly hurry = new Map<string, number>();
  constructor(all: Quests) { this.all = all; }
  left(w: Watcher): void { this.hurry.delete(w.id); }
  tick(now: number): void {
    const p = this.all.props.get('the-bees'), dt = Math.min(400, now - this.then); this.then = now;
    if (!p || p.now.s === 'go') return;
    const wants = (w: Watcher) => { const o = w.log.on.bees; return !!o && !o.aside; };
    if (p.now.s === 'rest') { const at = p.now.at, w = [...this.all.people.values()].find((q) => wants(q) && gap(q.at, at) < 5.5 && q.speed < 4.6); if (w) { p.now = { s: 'held', by: w.id, at: [...at], yaw: 0, since: now }; p.touched = now; this.hurry.set(w.id, 0); this.all.touch(p); } return; }
    const w = this.all.people.get(p.now.by); if (!w) return;
    p.touched = now;
    const at = p.now.at, d = gap(at, w.at);
    if (d > 2) { const k = Math.min(1, (Math.min(5, d * 1.5) * (dt / 1000)) / d); for (const i of [0, 1, 2] as const) at[i] += (w.at[i] - at[i]) * k; }
    if (!wants(w) || d > 20) { this.all.rest(p, at, 0, w.id, now); if (d > 20) this.all.near(w.at, 40, { k: 'oops', what: 'far', id: p.id }); return; }
    const fast = w.speed > 4.4 ? (this.hurry.get(w.id) ?? 0) + dt : 0; this.hurry.set(w.id, fast);
    if (fast < 900) return;
    const x = w.at[0] + Math.sin(w.yaw) * 13, z = w.at[2] + Math.cos(w.yaw) * 13;
    this.all.send(p, arc(at, [x, groundHeight(x, z), z], 2.5, 1.7), 'fly', 0, w.id, now); this.all.near(w.at, 60, { k: 'oops', what: 'race', id: p.id });
  }
}
const DAM_SIZE = 52, A_DAY = 3, A_HOUSE = 9;
export const VISITS: (new (all: Quests) => Visit)[] = [LongLog, Bees];
export type { P3 };
