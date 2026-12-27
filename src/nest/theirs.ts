// Other people's paws. Somebody at the nest holds one out to you, or somebody who jumped is standing in their own, and you may come along.
import { Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Game } from '../game/game.ts';
import { clamp, smoothstep } from '../engine/noise.ts';
import { Beaver } from '../play/beaver.ts';
import { wear } from '../play/hats.ts';
import { asGiant, atNest, LIP, nestAngle, nestPoint, standFor, asSmall } from '../../shared/nest.ts';
import { palmFloor } from '../../shared/palm.ts';
import type { PalmAt } from '../../shared/palm.ts';
import { groundHeight } from '../../shared/plan.ts';
import type { ToYou } from '../../shared/protocol.ts';
import type { Offered } from './held.ts';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** One paw that is not mine. `live` means that its owner is standing at the nest and moving it right now. */
interface Host { v: { x: number; z: number }; o: Offered; goal: PalmAt; live: boolean; heard: number; made: Beaver | null }

export class Theirs {
  private readonly g: Game;
  private readonly hosts = new Map<string, Host>();
  private readonly asked = new Set<string>();
  private readonly make: (look: { fur: number; scarf: string }, big: Beaver | null) => Promise<Offered>;
  constructor(game: Game, make: (look: { fur: number; scarf: string }, big: Beaver | null) => Promise<Offered>) { this.g = game; this.make = make; }

  /** Somebody's paw is here now, or gone. */
  hear(m: Extract<ToYou, { t: 'palm' }>): void { if (m.x === undefined) this.drop(m.id); else this.at(m.id, { x: m.x, y: m.y!, z: m.z!, yaw: m.yaw! }, false); }
  at(id: string, goal: PalmAt, live: boolean): void {
    const h = this.hosts.get(id), who = this.g.others.all.get(id);
    if (h && h.live === live) { h.goal = goal; h.heard = this.g.clock; return; }
    if (h) this.drop(id);
    if (!who || this.asked.has(id)) return;
    this.asked.add(id);
    void this.make({ fur: who.person.coat.fur, scarf: who.person.coat.scarf }, live ? who.beaver : null).then((o) => {
      this.asked.delete(id);
      if (!this.g.others.all.has(id) || this.hosts.has(id)) return;
      if (!live) wear(o.big, who.person.coat.hat);
      Object.assign(o.palm.at, goal); o.palm.curl = 0.2;
      const [x, , z] = asSmall([goal.x, 0, goal.z]); o.side = nestAngle(x, z) || Math.PI; o.lean = 0.7;
      this.g.town.group.add(o.palm.group); if (!live) this.g.town.group.add(o.big.group);
      this.hosts.set(id, { v: { x: 0, z: 0 }, o, goal, live, heard: this.g.clock, made: live ? null : o.big });
    });
  }
  drop(id: string): void {
    const h = this.hosts.get(id);
    if (!h) return;
    h.o.palm.group.removeFromParent(); h.made?.group.removeFromParent(); h.made?.dispose(); h.o.big.handless = false;
    this.hosts.delete(id);
  }
  giants(): Object3D[] { return [...this.hosts.values()].flatMap((h) => (h.made ? [h.made.group] : [])); }
  paws(): PalmAt[] { return [...this.hosts.values()].map((h) => h.o.palm.at); }
  /** Whose paw somebody at the nest is holding out, for the pose of their arm. */
  arm(id: string): Offered | null { const h = this.hosts.get(id); return h?.live ? h.o : null; }

  /** The paw I am standing in, if it is somebody else's. */
  under(): { id: string; o: Offered; v: { x: number; z: number } } | null {
    const { me } = this.g;
    if (me.leaf) return null;
    for (const [id, h] of this.hosts) { const f = palmFloor(h.o.palm.at, me.at.x, me.at.z); if (f !== null && me.at.y - f < 130 && me.at.y - f > -1.6 && (me.inAir || me.at.y - f < 1.6)) return { id, o: h.o, v: h.v }; }
    return null;
  }

  /** Where that paw is now, even if I am no longer over it. */
  where(id: string): PalmAt | null { return this.hosts.get(id)?.o.palm.at ?? null; }

  /** Before my feet move: every paw goes on, and mine is carried along if I stand in one. */
  before(dt: number): void {
    const { me } = this.g;
    for (const [id, h] of this.hosts) {
      const who = this.g.others.all.get(id);
      if (!who || this.g.clock - h.heard > 6 || (h.live && !atNest(who.at.x, who.at.y, who.at.z))) { this.drop(id); continue; }
      const p = h.o.palm.at, f = palmFloor(p, me.at.x, me.at.z), on = f !== null && !me.inAir && !me.leaf && Math.abs(me.at.y - f) < 1.6, k = 1 - Math.exp(-7 * dt), x = p.x, y = p.y, z = p.z;
      p.x += (h.goal.x - p.x) * k; p.y += (h.goal.y - p.y) * k; p.z += (h.goal.z - p.z) * k;
      if (h.live) p.yaw += wrap(Math.atan2(p.x - h.o.palm.elbow.x, p.z - h.o.palm.elbow.z) - p.yaw) * (1 - Math.exp(-3 * dt)); else p.yaw += wrap(h.goal.yaw - p.yaw) * k;
      const q = 1 - Math.exp(-6 * dt); h.v.x += ((p.x - x) / dt - h.v.x) * q; h.v.z += ((p.z - z) / dt - h.v.z) * q;
      if (on) { me.at.x += p.x - x; me.at.y += p.y - y; me.at.z += p.z - z; }
    }
  }
  tick(dt: number): void {
    for (const [id, h] of this.hosts) {
      const { o } = h, who = this.g.others.all.get(id)!, p = o.palm.at, low = p.y - groundHeight(p.x, p.z);
      o.palm.curl += (0.25 - 0.5 * smoothstep(10, 2, low) - o.palm.curl) * (1 - Math.exp(-4 * dt));
      if (h.live) { o.follow(dt); continue; }
      const [x, , z] = asSmall([p.x, 0, p.z]); o.side = wrap(o.side + clamp(wrap(nestAngle(x, z) - o.side), -1, 1) * 0.3 * dt); o.lean = clamp(standFor(p.x, p.z, o.side) + 0.2, 0.45, 1);
      o.sees.copy(who.at).setY(who.at.y + 0.9); o.does = { wave: who.waving > this.g.clock || who.mode === 'wave' ? 1 : 0, gasp: clamp(Math.abs(who.vy) / 26) };
      o.update(dt);
    }
  }
}
/** Where an arm that comes from this side of the nest begins, in the valley's own metres. */
export const shoulderOf = (side: number): Vector3 => new Vector3(...asGiant(nestPoint(side, LIP.r)));
