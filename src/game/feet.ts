// Getting about in the far valley, as the player sees, hears and presses it: slides, leaves, slings, clouds, and a friend's paw on all of them.
// The body itself is in src/play/me.ts; the numbers are in shared/.
import { Vector3 } from 'three';
import type { Game } from './game.ts';
import type { Interest } from './interest.ts';
import { VALLEY_WORDS } from './valley-words.ts';
import { smoothstep } from '../engine/noise.ts';
import { Flurry } from '../play/flurry.ts';
import { Leaves, Lie } from '../play/leaf.ts';
import type { MeEvents } from '../play/me.ts';
import type { Shot } from '../play/eye.ts';
import type { Other } from '../play/others.ts';
import type { ValleyBed } from '../play/valley-sound.ts';
import type { GripLook } from '../ui/grip.ts';
import { groundHeight, inTown } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import { inPond } from '../../shared/pond.ts';
import type { Mode } from '../../shared/protocol.ts';
import { stuffAt } from '../../shared/slope.ts';
import { slingNear, throwAt, throwSpeed } from '../../shared/slings.ts';
import { waterAt } from '../../shared/valley.ts';
import { bankAt, zonesAt } from '../../shared/wilds.ts';
import type { ZoneId } from '../../shared/wilds.ts';
import { breezeAt } from '../../shared/wind.ts';

/** Ways of moving in which a held paw takes somebody along, instead of being followed on foot. */
const TOWS: ReadonlySet<Mode> = new Set<Mode>(['slide', 'glide', 'nest', 'fling', 'drift']);
const BED: Record<ZoneId, ValleyBed> = { longgrass: 'meadow', sogwood: 'bog', redleaf: 'leaves', olddam: 'hollow', whitetooth: 'hush', windysteps: 'fifths', drop: 'brink' };
const touch = () => matchMedia('(pointer: coarse)').matches;

export class Feet {
  readonly flurry = new Flurry(groundHeight);
  readonly leaves = new Leaves();
  private readonly lie = new Lie();
  private readonly g: Game;
  /** What everybody else was doing a moment ago, to notice when it changes. */
  private readonly was = new Map<string, Mode>();
  private sounds: Partial<Record<ValleyBed, number>> = {};
  private soundAt = 0;
  private dip = 0.2;

  constructor(game: Game) { this.g = game; }

  /** What the body says, turned into sound, spray and a word or two. */
  readonly events: Partial<MeEvents> = {
    slide: (on) => {
      const { me, ears } = this.g, at = this.g.p3(me.at);
      if (on) { this.flurry.puff(...at, me.stuff, 0.6); ears.slap(at, 0.35, 'ground'); ears.voice(at, 'happy'); this.once('first-slide', VALLEY_WORDS.firstSlide(touch())); this.g.note('slide'); }
      else this.flurry.puff(...at, me.stuff, 0.5);
    },
    skim: (at, speed, n) => { const p = this.g.p3(at); this.splash(at, 0.3 + Math.min(0.5, speed * 0.02)); this.g.ears.skim(p, speed, n); if (n === 1) this.g.ears.voice(p, 'yelp'); this.jolt(0.3); },
    bonk: (at, speed) => { this.g.ears.bonk(this.g.p3(at), speed); this.flurry.puff(at.x, at.y + 0.3, at.z, this.g.me.stuff, Math.min(1.4, speed / 9)); this.jolt(Math.min(0.9, speed / 14)); },
    leaf: (open) => { const p = this.g.p3(this.g.me.at); if (open) { this.g.ears.leafOpen(p); this.jolt(0.18); this.once('first-leaf', VALLEY_WORDS.firstLeaf(touch())); this.g.note('leaf'); } else this.g.ears.leafShut(p); },
    noWings: () => this.once('no-wings', VALLEY_WORDS.noWings),
    creak: (q) => this.g.ears.windUp(q.from as P3),
    twang: (q) => { const p = q.from as P3; this.g.ears.twang(p); this.g.ears.voice(p, 'yelp'); this.jolt(0.8); this.flurry.puff(p[0], p[1], p[2], 'leaves', 0.8); this.g.note('sling'); this.g.done(`flew-${q.sling.id}`); },
    heap: (at) => { const p = this.g.p3(at); this.flurry.heap(...p); this.g.ears.heap(p); this.jolt(0.7); this.g.cues.at(this.g.link.beat + 1.6, () => this.g.ears.voice(p, 'sneeze')); },
    cloud: (deep) => { this.g.ears.cloud(this.g.p3(this.g.me.at)); this.g.ui.line(deep ? VALLEY_WORDS.cloud : VALLEY_WORDS.lifted, 7); },
  };
  private once(id: string, line: string): void { if (this.g.save.done.includes(id)) return; this.g.done(id); this.g.ui.line(line, 8); }
  private jolt(n: number): void { this.g.eye.jolt = Math.max(this.g.eye.jolt, n); }

  /** A splash and rings on any water that is not the pond. Nobody has to be asked. */
  splash(at: { x: number; y: number; z: number }, size: number): void {
    const y = waterAt(at.x, at.z) ?? at.y;
    this.g.town.pond?.spray.burst(new Vector3(at.x, y, at.z), { kind: 'crown', size: Math.max(0.3, size) });
    this.flurry.rings(at.x, y, at.z, size);
  }
  slapWater(at: Vector3, yaw: number, force: number): void { this.splash({ x: at.x - Math.sin(yaw) * 0.5, y: at.y, z: at.z - Math.cos(yaw) * 0.5 }, 0.3 + force * 0.4); }

  // ---- every frame

  tick(dt: number, time: number): void {
    const { g } = this, { me } = g, out = g.phase === 'town';
    if (me.mode === 'slide' && out) this.wake(me.at, me.vel.x, me.vel.z, me.stuff, me.lean, me.sliding?.tail ?? false, me.above, dt);
    if (me.mode === 'drift') this.flurry.cloud(me.at.x, me.at.y, me.at.z, me.vel.x, me.vel.y, me.vel.z, dt);
    if (me.leaf && breezeAt(me.at.x, me.at.y, me.at.z) > 0.2) this.once('first-wind', VALLEY_WORDS.firstWind);
    if (out) for (const o of g.others.all.values()) this.watch(o, dt);
    g.town.slings?.tick(dt, time, [...this.riders()], me.at);
    g.town.wind?.tick(me.at);
    this.flurry.lanterns(out ? g.others.lanterns() : []);
    this.flurry.update(dt);
  }
  private *riders() { const { me, others } = this.g; yield { x: me.at.x, z: me.at.z, mode: me.mode as string }; for (const o of others.all.values()) if (!o.person.place) yield { x: o.at.x, z: o.at.z, mode: o.mode as string }; }
  private wake(at: { x: number; y: number; z: number }, vx: number, vz: number, on: Parameters<Flurry['wake']>[5], lean: number, brake: boolean, above: number, dt: number): void { if (above < 0.12) this.flurry.wake(at.x, at.y, at.z, vx, vz, on, lean, brake, dt); }
  /** What somebody else is doing, seen and heard from here. Nothing about it is sent: their way of moving says it all. */
  private watch(o: Other, dt: number): void {
    const id = o.person.id, was = this.was.get(id) ?? o.mode;
    this.was.set(id, o.mode);
    if (!o.shown || o.person.place) return;
    const p: P3 = [o.at.x, o.at.y, o.at.z], { ears } = this.g;
    if (o.mode === 'slide' && o.far < 70 && o.speed > 1) { const y = groundHeight(o.at.x, o.at.z); this.wake(o.at, Math.sin(o.yaw) * o.speed, Math.cos(o.yaw) * o.speed, stuffAt(o.at.x, o.at.z).on, o.lean, false, o.at.y - y, dt); }
    if (o.mode === 'drift' && o.far < 90) this.flurry.cloud(...p, 0, o.vy, 0, dt * 0.7);
    if (o.mode === was) return;
    if (o.mode === 'nest') ears.windUp(p);
    if (o.mode === 'fling') { ears.twang(p); ears.voice(p, 'yelp'); }
    if (was === 'fling' && o.mode === 'flop') { if (waterAt(o.at.x, o.at.z) === null) { this.flurry.heap(...p); ears.heap(p); } }
    if (o.mode === 'glide') ears.leafOpen(p);
    if (o.mode === 'slide') this.flurry.puff(...p, stuffAt(o.at.x, o.at.z).on, 0.5);
    if (o.mode === 'slap' && !inPond(o.at.x, o.at.z, 0.6) && (waterAt(o.at.x, o.at.z) ?? -Infinity) > o.at.y) { this.slapWater(o.at, o.yaw, 0.6); ears.slap(p, 0.6, 'water'); }
  }

  /** The body on its slope, or under its leaf. */
  draw(dt: number, bank: number): void {
    const { me, beaver } = this.g;
    this.lie.pose(beaver.group, me.at, me.yaw, me.mode, me.speed, me.vel.y, me.lean, dt, bank);
    this.leaves.hold('me', me.mode === 'glide', beaver.group, me.lean, me.speed, me.vel.y);
  }

  /** Whoever holds a paw is carried along by whatever the other one does. True while that is so. */
  tow(o: Other, dt: number): boolean {
    const { me } = this.g;
    if (TOWS.has(o.mode)) { if (me.state !== 'free' && !me.beingTowed) return false; me.tow(o.at, o.yaw, o.mode, o.vy, dt); return true; }
    if (me.beingTowed) me.untow();
    return false;
  }

  // ---- what you press

  /** The tail button, when a press out here would do something else than slap. */
  button(): GripLook | null {
    const { me } = this.g;
    if (me.sliding) return { label: VALLEY_WORDS.brake, icon: 'tail', now: true, charge: me.sliding.tail ? 1 : undefined };
    return me.slideReady ? { label: VALLEY_WORDS.slide, icon: 'tail', now: true } : null;
  }
  get jumpLabel(): string | null { const would = this.g.me.jumpWould; return would === 'open' ? VALLEY_WORDS.open : would === 'let-go' ? VALLEY_WORDS.letGo : null; }

  interests(): Interest[] {
    const { me } = this.g;
    if (me.state !== 'free' || me.inAir || me.carrying) return [];
    const q = slingNear(me.at.x, me.at.z, 4);
    return q ? [{ id: `sling-${q.sling.id}`, kind: 'seat', at: new Vector3(q.from[0], q.from[1] + 0.4, q.from[2]), r: 2.9, text: VALLEY_WORDS.sling(VALLEY_WORDS.to[q.sling.id] ?? q.sling.label.toLowerCase()), choices: [{ id: 'sit', label: VALLEY_WORDS.sit }, { id: 'no', label: VALLEY_WORDS.later, quiet: true }], pick: (c) => { if (c === 'sit') me.sitIn(q); else this.g.dismiss(); } }] : [];
  }

  // ---- the camera

  /** A picture for whatever fast thing is going on, or null for the ordinary view. The player can always look about by hand. */
  shot(dt: number, sinceLook: number): Shot | null {
    const { me, eye, town } = this.g, tall = this.g.stage.camera.aspect < 0.8, free = sinceLook > 1.1;
    if (me.mode === 'slide' || me.mode === 'roll') {
      const v = me.speed, slope = Math.atan2(-me.vel.y, Math.max(3, v)), fast = smoothstep(3, 17, v);
      if (free && v > 1.5) eye.settle(Math.atan2(me.vel.x, me.vel.z), dt, 2.6 + 1.6 * fast, 0.2);
      this.dip += (Math.min(0.75, Math.max(0.05, slope)) - this.dip) * (1 - Math.exp(-2.6 * dt));
      // Low and close behind, tipped into the turn, with the hill it is about to go down in the picture.
      return eye.chase(me.at, town.walk, { back: 3.9 + 0.7 * fast, pitch: (free ? 0.36 : eye.pitch + 0.1) + this.dip * 0.75, tall: 0.6, ahead: 1.6 + 3 * fast, hold: 11, wide: 3 + 15 * fast, roll: me.lean * 0.13 * (0.4 + 0.6 * fast) });
    }
    this.dip = 0.2;
    if (me.mode === 'glide') {
      const lift = me.vel.y > 1.5;
      if (free) eye.settle(me.yaw, dt, 1.7, 0.2);
      return eye.chase(me.at, town.walk, { back: 5.4, pitch: free ? (lift ? 0.06 : 0.3) : eye.pitch, tall: 1.45, ahead: 1.6, hold: 6.5, wide: 8 + (lift ? 5 : 0), roll: me.lean * 0.1 });
    }
    const s = me.slung;
    if (s) {
      const { q, t } = s, sx = Math.sin(q.yaw), sz = Math.cos(q.yaw), [x, y, z] = q.from;
      eye.yaw = q.yaw;
      if (me.state === 'nest' || t < 0.3) {
        // From behind and a little to one side: the bow of the tree, whoever is in it, and the sky it is aimed at.
        const near = smoothstep(0, 1.4, me.state === 'nest' ? t : 1.4), back = (tall ? 5.2 : 4.1) - 0.8 * near, side = tall ? 1.5 : 2.4;
        const at = new Vector3(x - sx * back + sz * side, y + 1.5 - 0.3 * near, z - sz * back - sx * side);
        at.y = Math.max(at.y, groundHeight(at.x, at.z) + 0.5);
        return { at, to: new Vector3(x + sx * 1.4, y + 0.9 + 0.5 * near, z + sz * 1.4), hold: me.state === 'nest' ? 5 : 9, wide: 4 + 6 * near };
      }
      const v = throwSpeed(q, t), u = t / q.time, l = Math.hypot(...v), d = [v[0] / l, v[1] / l, v[2] / l] as const, land = smoothstep(0.55, 0.95, u), end = throwAt(q, q.time);
      // The camera is thrown too: it aims at where the beaver will be by the time it gets there, or it would be left far behind.
      const lead = 0.115 * smoothstep(0.3, 0.9, t), back = tall ? 5 : 4;
      const at = new Vector3(me.at.x - d[0] * back + v[0] * lead + sz * 1.1, me.at.y - d[1] * 3.4 + v[1] * lead + 1.2 + 1.8 * land, me.at.z - d[2] * back + v[2] * lead - sx * 1.1);
      at.y = Math.max(at.y, groundHeight(at.x, at.z) + 0.8);
      const to = new Vector3(me.at.x + d[0] * 1.2 + v[0] * lead * 0.8, me.at.y + 0.6 + d[1] * 0.8 + v[1] * lead * 0.8, me.at.z + d[2] * 1.2 + v[2] * lead * 0.8).lerp(new Vector3(...end), land * 0.3);
      return { at, to, hold: 8, wide: 12 - 4 * land };
    }
    const c = me.drifting;
    if (c) {
      const u = c.t / c.d.time;
      if (!c.d.deep) return { at: new Vector3(me.at.x + 3.5, me.at.y + 1.7, me.at.z + 5), to: me.at.clone().add(new Vector3(0, 0.4, 0)), hold: 3, wide: 4 };
      // Out over the sky, looking back at the edge of the world as it comes past.
      eye.yaw = Math.PI;
      const near = smoothstep(0, 0.2, u) * (1 - smoothstep(0.8, 1, u));
      return { at: new Vector3(me.at.x + 3.6 + 2 * near, me.at.y + 1.5 + 1.8 * near, me.at.z + 5.5 + 5 * near), to: new Vector3(me.at.x - 0.6, me.at.y + 0.3 + 0.9 * near, me.at.z - 3), hold: 2.6, wide: 6 * near };
    }
    return null;
  }

  // ---- what it sounds like

  /** The beds for this place and this way of moving. `town` is what is left of town's own. */
  beds(dt: number, night: number): { town: number; wind: number; water: number; levels: Partial<Record<ValleyBed, number>> } {
    const { me, phase } = this.g, { x, y, z } = me.at, out = phase === 'town' ? smoothstep(46, 104, Math.hypot(x, z - 6)) * (inTown(x, z) ? 0 : 1) : 0;
    this.soundAt -= dt;
    if (this.soundAt <= 0) {
      this.soundAt = 0.25;
      const w = out > 0 ? zonesAt(x, z) : null;
      for (const id of Object.keys(BED) as ZoneId[]) this.sounds[BED[id]] = w ? out * smoothstep(0.08, 0.75, w[id]) * (id === 'longgrass' ? 0.85 - 0.45 * night : 0.85) : 0;
      if (w) this.sounds.brink = Math.max(this.sounds.brink ?? 0, out * smoothstep(540, 648, z) * (1 - smoothstep(60, 190, Math.abs(x))));
    }
    const high = Math.max(0, Math.min(1, (y - groundHeight(x, z)) / 26)), v = me.vel.length(), breeze = out ? breezeAt(x, y, z) : 0, rush = me.mode === 'slide' ? smoothstep(4, 22, v) * 0.85 : me.mode === 'fling' ? 0.95 : me.mode === 'glide' ? 0.3 + smoothstep(4, 14, v) * 0.3 + breeze * 0.4 : me.inAir ? smoothstep(6, 30, v) : 0;
    this.sounds.belly = me.mode === 'slide' && me.above < 0.15 ? Math.min(1, 0.2 + v / 19) * (me.stuff === 'ice' || me.stuff === 'snow' ? 0.85 : 1) : 0;
    this.sounds.flutter = me.mode === 'glide' ? 0.45 + 0.4 * smoothstep(5, 14, v) + 0.15 * breeze : 0;
    return { town: 1 - out, wind: out ? Math.max(rush, 0.1 + 0.35 * high + smoothstep(30, 110, y) * 0.3) : rush, water: out ? 0.62 * (1 - smoothstep(0, 26, Math.max(0, bankAt(x, z)))) : 0, levels: this.sounds };
  }
}
