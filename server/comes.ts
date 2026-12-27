// "Come to me": links that lead to where somebody stands. Each holds a place, a room and whose it is, never a key, and is gone after a day.
import { spotOf } from '../shared/where.ts';
import type { Spot } from '../shared/where.ts';
import type { P3 } from '../shared/plan.ts';
import type { Store } from '../shared/room.ts';

export interface Come { code: string; by: string; name: string; room: string; friends: boolean; /** Null while they are on an island: then it leads to wherever they are. */ at: P3 | null; yaw: number; until: number }
const DAY = 86_400_000, EACH = 4, MOST = 2000, KEY = 'desk:comes';
export const COME_CODE = /^c[a-z2-9]{10}$/;

export class Comes {
  private readonly all = new Map<string, Come>();
  private readonly store: Store;
  private readonly now: () => number;
  constructor(store: Store, now: () => number) {
    this.store = store; this.now = now;
    for (const c of JSON.parse(store.privateGet?.(KEY) ?? '[]') as Come[]) if (c.until > now()) this.all.set(c.code, c);
  }
  /** The browser made the code up, so that a tap can share it at once. A code somebody already has is refused. */
  make(code: unknown, from: Omit<Come, 'code' | 'until'>): string | null {
    if (typeof code !== 'string' || !COME_CODE.test(code) || this.all.has(code)) return 'That link did not work. Try it once more.';
    this.tidy();
    const mine = [...this.all.values()].filter((c) => c.by === from.by);
    for (const old of mine.slice(0, Math.max(0, mine.length - EACH + 1))) this.all.delete(old.code);
    if (this.all.size >= MOST) this.all.delete(this.all.keys().next().value!);
    this.all.set(code, { ...from, code, until: this.now() + DAY });
    this.save();
    return null;
  }
  find(code: unknown): Come | null { const c = typeof code === 'string' ? this.all.get(code) : undefined; return c && c.until > this.now() ? c : null; }
  static spot(c: Come): Spot { return c.at ? spotOf(...c.at) : 'town'; }
  /** Somebody who is forgotten leaves no open door behind. */
  forget(owner: string): void { let gone = false; for (const c of this.all.values()) if (c.by === owner) { this.all.delete(c.code); gone = true; } if (gone) this.save(); }
  private tidy(): void { for (const c of this.all.values()) if (c.until <= this.now()) this.all.delete(c.code); }
  private save(): void { this.store.privateSet?.(KEY, JSON.stringify([...this.all.values()])); }
}
