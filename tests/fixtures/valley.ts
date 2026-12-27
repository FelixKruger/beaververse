// A valley without a browser: a clock you move by hand, and beavers who go where they are told.
import { MemoryStore } from '../../shared/room.ts';
import { groundHeight } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import type { Mode } from '../../shared/protocol.ts';
import { openBook, Quests } from '../../shared/quest-room.ts';
import type { Host, QuestAct, QuestNews } from '../../shared/quest-room.ts';
import { questFiles } from '../../server/quest-files.ts';

openBook(questFiles());
export const land = (x: number, z: number): P3 => [x, groundHeight(x, z), z];
export class Valley {
  now = 1_760_000_000_000 - (1_760_000_000_000 % 2_400_000);
  writes: string[] = [];
  /** Is there any left today, and how much was used. */
  paper = true; pages = 0;
  readonly store = new MemoryStore();
  folk: P3[] = [[0, 0, 20], [4, 0, 20], [8, 0, 20], [12, 0, 20], [16, 0, 20], [20, 0, 20]];
  quests: Quests;
  constructor() { this.quests = this.make(); }
  private make(): Quests {
    const rows = { privateGet: (k: string) => this.store.privateGet(k), privateSet: (k: string, v: string | null) => { this.writes.push(k); this.store.privateSet(k, v); } };
    return new Quests(rows, { room: () => this.paper, wrote: () => { this.pages++; } }, () => 0.4);
  }
  /** The plug is pulled, and somebody puts it back. */
  restart(): void { this.quests.close(this.now); this.quests = this.make(); }
  beaver(id: string, at: P3, host: Partial<Host> = {}): Beaver { return new Beaver(this, id, at, host); }
  wait(ms: number, each?: () => void): void { for (let t = 0; t < ms; t += 50) { this.now += 50; each?.(); this.quests.tick(this.now); } }
}
export class Beaver {
  readonly heard: QuestNews[] = [];
  mode: Mode = 'stand';
  yaw = 0;
  /** What the room knows about them. */
  host: Partial<Host> = {};
  readonly v: Valley;
  readonly id: string;
  at: P3;
  constructor(v: Valley, id: string, at: P3, host: Partial<Host> = {}) { this.v = v; this.id = id; this.at = at; this.host = host; this.do({ do: 'hello' }); }
  do(m: QuestAct): string | null {
    return this.v.quests.act(this.id, `Name ${this.id}`, this.at, this.yaw, this.mode, m as unknown as Record<string, unknown>, this.v.now, { send: (n) => this.heard.push(JSON.parse(JSON.stringify(n)) as QuestNews), folk: () => this.v.folk, pause: () => {}, ...this.host });
  }
  be(at: P3, mode: Mode = this.mode): void { this.at = at; this.mode = mode; this.v.quests.moved(this.id, at, this.yaw, mode, this.v.now); }
  /** Go there in a straight line, or over whatever ground there is. */
  go(to: P3, speed = 5.6, mode: Mode = 'run', ground = false): void {
    const from = this.at, far = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]), n = Math.max(1, Math.ceil((far / speed) * 12.5));
    this.yaw = Math.atan2(to[0] - from[0], to[2] - from[2]);
    for (let i = 1; i <= n; i++) {
      const u = i / n, x = from[0] + (to[0] - from[0]) * u, z = from[2] + (to[2] - from[2]) * u;
      this.v.now += 80; this.be([x, ground ? groundHeight(x, z) : from[1] + (to[1] - from[1]) * u, z], mode); this.v.quests.tick(this.v.now);
    }
    this.be(this.at, mode === 'carry' ? 'carry' : 'stand'); this.v.wait(250);
  }
  slap(power = 1, what?: string, yaw = this.yaw): string | null { return this.do({ do: 'slap', yaw, power, ...(what ? { what } : {}) }); }
  /** Slap a rhythm, in beats, a little unevenly like anybody. */
  beat(beats: number[], wobble = 40): void { const from = this.v.now; for (const [i, b] of beats.entries()) { const until = from + b * 600 + (i ? (i % 2 ? wobble : -wobble) : 0); this.v.wait(until - this.v.now); this.slap(0.5); } }
  still(beats: number, mode: Mode = 'stand'): void { this.be(this.at, mode); this.v.wait(beats * 600 + 300); }
  get log() { return this.v.quests.logOf(this.id); }
  step(quest: string): number { return this.log.on[quest]?.s ?? (this.log.done[quest] ? 99 : -1); }
  said(quest: string): string[] { return this.heard.flatMap((n) => (n.k === 'now' && n.id === quest && n.say !== 'n' ? [n.say + (n.miss ? ` ${n.miss}` : '')] : [])); }
}
