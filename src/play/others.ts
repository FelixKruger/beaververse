import { Group, Vector3 } from 'three';
import { Beaver } from './beaver.ts';
import { Caddis } from './caddis.ts';
import { wear } from './hats.ts';
import { MODES } from '../../shared/protocol.ts';
import type { Mode, Person, ToYou } from '../../shared/protocol.ts';

interface Seen { at: number; p: [number, number, number]; yaw: number; mode: Mode; vy: number; pitch: number }
/** Someone else's beaver, drawn a moment in the past so it always moves smoothly. */
export interface Other { person: Person; beaver: Beaver; at: Vector3; yaw: number; mode: Mode; vy: number; seen: Seen[]; light: Caddis | null; speed: number; says: { id?: string; text: string; until: number } | null; rang: number; waving: number; card: number; posed: number }

const LATE = 0.13;

export class Others {
  readonly group = new Group();
  readonly all = new Map<string, Other>();

  join(person: Person): void {
    this.leave(person.id);
    const beaver = new Beaver({ fur: person.coat.fur, scarf: person.coat.scarf });
    this.group.add(beaver.group); wear(beaver, person.coat.hat);
    const o: Other = { person, beaver, at: new Vector3(...person.at), yaw: person.yaw, mode: person.mode, vy: 0, seen: [], light: null, speed: 0, says: null, rang: 0, waving: 0, card: 0, posed: 0 };
    this.all.set(person.id, o);
    this.companion(person.id, person.companion);
  }
  companion(id: string, c: Person['companion']): void {
    const o = this.all.get(id);
    if (!o) return;
    o.person.companion = c;
    if (o.light) { this.group.remove(o.light.group); o.light = null; }
    if (c) { o.light = new Caddis({ wings: c.wings, hue: c.hue, beat: c.beat, live: c.live }); this.group.add(o.light.group); }
  }
  leave(id: string): void {
    const o = this.all.get(id);
    if (!o) return;
    this.group.remove(o.beaver.group);
    if (o.light) this.group.remove(o.light.group);
    wear(o.beaver, null); o.beaver.dispose();
    this.all.delete(id);
  }
  clear(): void { for (const id of [...this.all.keys()]) this.leave(id); }

  moves(m: Extract<ToYou, { t: 'moves' }>['m'], now: number): void {
    for (const [id, x, y, z, yaw, mode, vy, pitch = 0] of m) {
      const o = this.all.get(id);
      if (!o) continue;
      o.seen.push({ at: now, p: [x, y, z], yaw, mode: MODES[mode] ?? 'stand', vy, pitch });
      if (o.seen.length > 12) o.seen.shift();
    }
  }
  say(id: string, text: string, now: number, line?: string): void { const o = this.all.get(id); if (o) o.says = { id: line, text, until: now + 3 + text.length * 0.06 }; }

  /** `here` is the island you are on, or null in town. Everyone somewhere else is out of sight. */
  update(dt: number, now: number, here: string | null, viewer: Vector3): void {
    for (const o of this.all.values()) {
      const near = (o.person.place ?? null) === here;
      o.beaver.group.visible = near;
      if (o.light) o.light.group.visible = near;
      if (o.says && o.says.until < now) o.says = null;
      const t = now - LATE, s = o.seen;
      while (s.length > 2 && s[1]!.at <= t) s.shift();
      const a = s[0], b = s[1] ?? a, was = o.at.clone(), yawWas = o.yaw;
      if (a && b) {
        const k = b.at > a.at ? Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at))) : 1;
        const goal = new Vector3(a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k, a.p[2] + (b.p[2] - a.p[2]) * k);
        if (goal.distanceTo(o.at) > 12) o.at.copy(goal); else o.at.lerp(goal, 1 - Math.exp(-24 * dt));
        o.yaw += Math.atan2(Math.sin(b.yaw - o.yaw), Math.cos(b.yaw - o.yaw)) * (1 - Math.exp(-14 * dt));
        o.mode = k > 0.5 ? b.mode : a.mode; o.vy = b.vy;
      }
      o.speed += (Math.hypot(o.at.x - was.x, o.at.z - was.z) / dt - o.speed) * (1 - Math.exp(-10 * dt));
      if (!near) { o.posed = now; continue; }
      o.beaver.group.position.copy(o.at);
      o.beaver.group.rotation.set(0, o.yaw, 0);
      const far = o.at.distanceToSquared(viewer) > 22 * 22;
      if (far && now - o.posed < 0.1) continue;
      const poseDt = Math.min(0.1, Math.max(dt, now - o.posed)); o.posed = now;
      const pitch = o.at.y > 0.7 && (o.mode === 'air' || o.mode === 'flop') ? (b?.pitch ?? 0) - (o.mode === 'flop' && b?.pitch ? Math.PI / 2 : 0) : undefined;
      o.beaver.update(poseDt, { mode: o.card > now ? 'carry' : o.waving > now ? 'wave' : o.mode, flip: pitch, speed: o.speed, vy: o.vy, charge: o.mode === 'rear' ? 0.8 : 0, lean: 0, turn: (o.yaw - yawWas) / dt, wet: 0.4, look: null });
      o.light?.update(poseDt, { home: o.at.clone().add(new Vector3(Math.cos(o.yaw) * -0.62, 1.5, Math.sin(o.yaw) * 0.62)), look: null, mood: o.says ? 'talk' : 'rest' });
    }
  }
}
