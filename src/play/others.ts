import { Group, Vector3 } from 'three';
import { Beaver } from './beaver.ts';
import { Caddis } from './caddis.ts';
import { wear } from './hats.ts';
import { Lie } from './leaf.ts';
import type { Leaves } from './leaf.ts';
import { SIGHT } from '../../shared/near.ts';
import { asSmall, atNest, pawHeight } from '../../shared/nest.ts';
import { MODES } from '../../shared/protocol.ts';
import type { Mode, Person, ToYou } from '../../shared/protocol.ts';

interface Seen { at: number; p: [number, number, number]; yaw: number; mode: Mode; vy: number; pitch: number }
/** Someone else's beaver, drawn a moment in the past so it always moves smoothly. */
export interface Other {
  person: Person; beaver: Beaver; at: Vector3; yaw: number; mode: Mode; vy: number; seen: Seen[]; light: Caddis | null; speed: number; says: { id?: string; text: string; until: number } | null; rang: number; waving: number; card: number; posed: number;
  /** How far in the past it is drawn, which follows how often it is heard of. */
  late: number; heard: number; lean: number; lie: Lie; /** A paw in the valley, while this one leans over the nest. */ reach: { x: number; z: number; press: number; puff: number; lean: number; at: number; y?: number } | null; /** Metres away, and whether it is drawn at all. */ far: number; shown: boolean;
}

/** Beside you, a tenth of a second is enough. Somebody heard of seldom is drawn further back, so that there is always a next step to walk to. */
const LATE = 0.13, LATEST = 2.4;

const PAW = new Vector3();
export class Others {
  readonly group = new Group();
  readonly all = new Map<string, Other>();
  /** Where the wrist of somebody ends who holds a paw out from the nest, in the nest's own metres. */
  wrist: (id: string) => Vector3 | null = () => null;

  join(person: Person): void {
    this.leave(person.id);
    const beaver = new Beaver({ fur: person.coat.fur, scarf: person.coat.scarf });
    this.group.add(beaver.group); wear(beaver, person.coat.hat);
    const o: Other = { person, beaver, at: new Vector3(...person.at), yaw: person.yaw, mode: person.mode, vy: 0, seen: [], light: null, speed: 0, says: null, rang: 0, waving: 0, card: 0, posed: 0, late: LATE, heard: 0, lean: 0, lie: new Lie(), reach: null, far: 0, shown: true };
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
    for (const [id, x, y, z, yaw, mode, vy, pitch = 0, ago = 0] of m) {
      const o = this.all.get(id);
      if (!o) continue;
      const before = o.seen.at(-1), leap = before && Math.hypot(x - before.p[0], y - before.p[1], z - before.p[2]) > 14 + 60 * Math.max(0.08, now - ago / 1000 - before.at);
      // Suddenly somewhere else altogether: forget the way there, and draw them there now.
      if (leap) { o.seen.length = 0; o.heard = 0.1; o.late = LATE; }
      const last = o.seen.at(-1), at = Math.max(now - ago / 1000, (last?.at ?? -Infinity) + 0.001), gap = last ? at - last.at : 0;
      // After standing still for a while the next step is news, not a slow stroll from there to here.
      if (last && gap > 3) o.seen.push({ ...last, at: at - 0.1 });
      else if (last) o.heard += (Math.min(2.2, gap) - o.heard) * (gap > o.heard ? 0.5 : 0.25);
      o.seen.push({ at, p: [x, y, z], yaw, mode: MODES[mode] ?? 'stand', vy, pitch });
      if (o.seen.length > 14) o.seen.shift();
    }
  }
  say(id: string, text: string, now: number, line?: string): void { const o = this.all.get(id); if (o) o.says = { id: line, text, until: now + 3 + text.length * 0.06 }; }

  /** `here` is the island you are on, or null in town. Everyone somewhere else is out of sight, and so is everyone too far off to be more than a light. */
  update(dt: number, now: number, here: string | null, viewer: Vector3, leaves?: Leaves): void {
    for (const o of this.all.values()) {
      const near = (o.person.place ?? null) === here;
      if (o.says && o.says.until < now) o.says = null;
      const want = Math.min(LATEST, Math.max(LATE, o.heard * 1.2 + 0.03)), s = o.seen;
      o.late += (want - o.late) * (1 - Math.exp(-(want > o.late ? 5 : 2.2) * dt));
      const t = now - o.late;
      while (s.length > 2 && s[1]!.at <= t) s.shift();
      const a = s[0], b = s[1] ?? a, wasX = o.at.x, wasZ = o.at.z, yawWas = o.yaw;
      if (a && b) {
        const k = b.at > a.at ? Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at))) : 1, gap = Math.max(0.08, b.at - a.at), quick = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]) / gap;
        // Somebody fast flies on for a moment when the next word of them is late. Somebody slow just waits.
        const on = quick > 12 && quick < 90 && t > b.at && b.at > a.at ? Math.min(0.5, t - b.at) / gap : 0;
        const goal = new Vector3(a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k, a.p[2] + (b.p[2] - a.p[2]) * k);
        if (on) goal.set(goal.x + (b.p[0] - a.p[0]) * on, goal.y + (b.p[1] - a.p[1]) * on, goal.z + (b.p[2] - a.p[2]) * on);
        const off = goal.distanceTo(o.at);
        // A real jump from one place to another is a cut. A sling or a long fall is only fast.
        // Whoever has fallen behind is caught up with in a hurry, never in one frame.
        if (off > 12 + quick * 1.6 || quick > 90) o.at.copy(goal); else if (off > 1e-4) o.at.lerp(goal, Math.min(1 - Math.exp(-24 * dt), ((quick * 1.35 + 9) * dt) / off));
        o.yaw += Math.atan2(Math.sin(b.yaw - o.yaw), Math.cos(b.yaw - o.yaw)) * (1 - Math.exp(-14 * dt));
        o.mode = k > 0.5 ? b.mode : a.mode; o.vy = b.vy;
      }
      o.speed += (Math.hypot(o.at.x - wasX, o.at.z - wasZ) / dt - o.speed) * (1 - Math.exp(-10 * dt));
      o.far = near ? o.at.distanceTo(viewer) : Infinity;
      // Whoever stands at the nest is seen from everywhere, only much bigger.
      const up = near && atNest(o.at.x, o.at.y, o.at.z);
      if (o.reach && (!up || now - o.reach.at > 3)) o.reach = null;
      o.shown = up || o.far < SIGHT + (o.shown ? 6 : 0);
      o.beaver.group.visible = o.shown;
      if (o.light) o.light.group.visible = o.shown;
      if (!o.shown) { o.posed = now; continue; }
      const turn = Math.atan2(Math.sin(o.yaw - yawWas), Math.cos(o.yaw - yawWas)) / Math.max(dt, 1e-3), leans = o.mode === 'slide' || o.mode === 'glide';
      o.lean += ((leans ? Math.min(1, Math.max(-1, -turn * (o.mode === 'glide' ? 0.6 : 0.5))) : 0) - o.lean) * (1 - Math.exp(-5 * dt));
      o.lie.pose(o.beaver.group, o.at, o.yaw, o.mode, o.speed, o.vy, o.lean, dt);
      leaves?.hold(o.person.id, o.mode === 'glide', o.beaver.group, o.lean, o.speed, o.vy);
      if (o.far > 22 && !up && now - o.posed < 0.1) continue;
      const poseDt = Math.min(0.1, Math.max(dt, now - o.posed)); o.posed = now;
      const pitch = o.at.y > 0.7 && (o.mode === 'air' || o.mode === 'flop') ? (b?.pitch ?? 0) - (o.mode === 'flop' && b?.pitch ? Math.PI / 2 : 0) : undefined;
      const wrist = this.wrist(o.person.id);
      if (wrist) { o.beaver.update(poseDt, { mode: 'offer' as never, speed: 0, vy: 0, charge: o.reach?.lean ?? 0.6, lean: 0, turn: 0, wet: 0, paw: wrist, look: wrist, does: { wave: o.waving > now ? 1 : 0, gasp: 0 } }); continue; }
      o.beaver.update(poseDt, { mode: o.card > now ? 'carry' : o.waving > now ? 'wave' : o.mode, flip: pitch, speed: o.speed, vy: o.vy, charge: o.mode === 'rear' ? 0.8 : o.mode === 'lean' ? o.reach?.lean ?? 0 : 0, paw: o.reach ? PAW.set(...asSmall([o.reach.x, pawHeight(o.reach.x, o.reach.z, o.reach.press), o.reach.z])) : null, breath: o.reach?.puff ?? 0, lean: o.lean, turn: leans ? 0 : turn, wet: o.mode === 'slide' ? 0.1 : 0.4, look: null });
      o.light?.update(poseDt, { home: o.at.clone().add(new Vector3(Math.cos(o.yaw) * -0.62, 1.5, Math.sin(o.yaw) * 0.62)), look: null, mood: o.says ? 'talk' : 'rest' });
    }
  }
  /** Somebody has a paw in the valley, or has taken it out again. */
  reach(m: Extract<ToYou, { t: 'reach' }>, now: number): void {
    const o = this.all.get(m.id);
    if (o) o.reach = m.x === undefined ? null : { x: m.x, z: m.z!, press: m.press!, puff: m.puff!, lean: m.lean!, at: now, ...(m.y === undefined ? {} : { y: m.y }) };
  }
  /** Everybody who stands at the nest right now. */
  atNest(): Group[] { const out: Group[] = []; for (const o of this.all.values()) if (o.beaver.group.visible && atNest(o.at.x, o.at.y, o.at.z)) out.push(o.beaver.group); return out; }
  /** Paws in the valley that are not mine. */
  reaching(): { x: number; z: number; press: number }[] { const out = []; for (const o of this.all.values()) if (o.reach) out.push(o.reach); return out; }
  /** Those too far away to draw, as lights at about the height of a lantern. */
  lanterns(): { x: number; y: number; z: number; near: number; c: [number, number, number] }[] {
    const out = [];
    for (const o of this.all.values()) if (!o.shown && o.far < Infinity) out.push({ x: o.at.x, y: o.at.y + 1.5, z: o.at.z, near: Math.min(1, (o.far - SIGHT + 20) / 30) * 0.9, c: [1, 0.62, 0.24] as [number, number, number] });
    return out;
  }
}
