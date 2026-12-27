// Small shows for small quests: a snail race, a moose who will not go first, ice with opinions, a bored echo, a breath out of a cave, a swarm and a plank.
import { CircleGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import type { Object3D, Sprite } from 'three';
import type { Shot } from '../play/eye.ts';
import type { GripLook } from '../ui/grip.ts';
import type { Meter } from '../ui/banner.ts';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import type { Lamp } from '../engine/stage.ts';
import { glow } from './props.ts';
import type { Drawn } from './props.ts';
import { cut, dark, egg, fire, gold, moss, ring, rope, stone, white, wood } from '../wilds/patches/joinery.ts';
import type { Act } from './acts.ts';
import type { QuestPlay } from './play.ts';
import { bee } from '../wilds/bodies/folk.ts';
import { Door } from './scenery.ts';
import type { Air, Stand } from './scenery.ts';
import { FOLK } from './people.ts';
import { SHOW_WORDS as W } from './words.ts';
import { HIVE, MARSH, PEOPLE } from '../../shared/far-solids.ts';
import { clamp, lerp, smoothstep } from '../../shared/noise.ts';
import { groundHeight } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import { here } from '../../shared/quest.ts';
import type { Quest, Step } from '../../shared/quest.ts';

const UP = new Vector3(0, 1, 0), AMBER = new Color('#ffc14d');
/** What they share: a way to the body that stands in the valley, and to whoever is at it. */
class Show {
  protected readonly p: QuestPlay;
  constructor(p: QuestPlay) { this.p = p; }
  protected body(who: string): Object3D | undefined { return this.p.g.town.wilds?.places.props.get(who); }
  protected far(at: readonly number[]): number { return Math.hypot(at[0]! - this.p.me.at.x, at[2]! - this.p.me.at.z); }
  protected talk(who: string, text: string, seconds: number, up = 1.6): void { const b = this.body(who); if (b) this.p.say(`who-${who}`, () => b.position, FOLK[who]?.name ?? '', text, seconds, up); }
}

/** One metre to go. They take their time, and one of them stops for a chat. */
export class Race extends Show implements Act {
  private said = -1;
  private at = 0;
  tick(dt: number, _time: number, air: Air): void {
    const s = air.at('the-race'), dot = this.body('racing-snail-a'), gert = this.body('racing-snail-b'); if (!dot || !gert) return;
    const n = s ? s.n : 0; this.at += (n - this.at) * Math.min(1, dt * 2);
    const u = this.at / 40, a = PEOPLE['racing-snail-a']!, b = PEOPLE['racing-snail-b']!; dot.position.z = a[2] + 1.05 * u; gert.position.z = b[2] + 1.15 * (u < 0.35 ? u * 1.7 : u < 0.72 ? 0.595 : 0.595 + (u - 0.72) * 1.1);
    const i = Math.floor(n / 5); if (n < 1) { this.said = -1; return; } if (i === this.said) return; this.said = i;
    const line = W.race[i]; if (line) this.talk(line[0] ? 'racing-snail-b' : 'racing-snail-a', line[1], 2.8, 1.25);
  }
  shot(tall: boolean): Shot | null { const s = this.p.step('the-race'), n = this.p.n.get('the-race') ?? 0; if (!s || n < 3 || this.far(PEOPLE['racing-snail-a']!) > 7) return null; const a = PEOPLE['racing-snail-a']!; return { at: new Vector3(a[0] + 0.7, a[1] + 0.75, a[2] + (tall ? 4.4 : 3.5)), to: new Vector3(a[0] + 0.55, a[1] + 0.4, a[2] + 0.5), hold: 1.6, wide: -8 }; }
}

/** Hector walks over whoever lies down for him, very carefully, and says sorry to each paw. */
export class Moose extends Show implements Act {
  private u = 0;
  private over = 0;
  private step_ = 0;
  tick(dt: number, time: number, air: Air): void {
    const m = this.body('moose'); if (!m) return;
    const s = air.at('after-you'), n = s ? s.n : 0;
    if (this.over > 0) this.over -= dt;
    const want = this.over > 0 ? 1 : n / 12; this.u += clamp(want - this.u, -dt * 0.3, dt * 0.16);
    const from = PEOPLE.moose!, to = MARSH.points[0]!, mid = MARSH.points[2]!, k = smoothstep(0, 1, this.u), x = k < 0.5 ? lerp(from[0], mid[0], k * 2) : lerp(mid[0], to[0], k * 2 - 1), z = k < 0.5 ? lerp(from[2], mid[2], k * 2) : lerp(mid[2], to[2], k * 2 - 1), going = Math.abs(want - this.u) > 0.01;
    m.position.x = x; m.position.z = z; m.position.y = Math.max(groundHeight(x, z), -0.12) + (going ? Math.abs(Math.sin(time * 3.4)) * 0.16 : 0.02);
    if (going) { m.rotation.z += Math.sin(time * 3.4) * 0.05; if (Math.floor(time * 1.1) !== this.step_) { this.step_ = Math.floor(time * 1.1); this.p.g.ears.bonk([x, 0, z], 4); if (n > 2 && this.step_ % 2 === 0) this.talk('moose', W.moose[this.step_ / 2 % W.moose.length | 0]!, 1.7, 3.9); } }
  }
  happened(q: Quest, m: { say: string }): void { if (q.id === 'after-you' && m.say === 'done') this.over = 24; }
  shot(tall: boolean): Shot | null { const n = this.p.n.get('after-you') ?? 0, { me } = this.p; if (!this.p.lying || n < 0.5) return null; return { at: me.at.clone().add(new Vector3(-1.2, 1.15, tall ? 6.8 : 5.2)), to: me.at.clone().add(new Vector3(-0.6, 1.1, 0)), hold: 2 }; }
}

/** The crack in the frozen pond, and the fish who has not seen the sky since autumn. */
export class Ice extends Show implements Act {
  private cracks: Mesh[] = [];
  private up = 0;
  private hole: Mesh | null = null;
  stands(): Stand[] {
    return [{ id: 'ice-cracks', at: [-128, 41, 520], r: 80, build: () => {
      const g = new Group(); for (let i = 0; i < 3; i++) { const k = new Kit(120 + i); for (let j = 0; j < 7; j++) { const a = (j / 7) * Math.PI * 2 + i * 0.5; let x = 0, z = 0; for (let s = 0; s < 3 + i; s++) { const b = a + Math.sin(j * 7 + s * 3 + i) * 0.5, l = 0.75 + i * 0.22, u = x + Math.cos(b) * l, v = z + Math.sin(b) * l; k.log([x, 0, z], [u, 0, v], 0.045 - s * 0.006, 0.035 - s * 0.006, white, 4); x = u; z = v; } } const m = new Mesh(k.build(), new MeshBasicMaterial({ color: '#f4fcff' })); m.position.y = 41.03 + i * 0.004; m.visible = false; this.cracks.push(m); g.add(m); }
      const h = new Kit(124); h.turned([[0, 0.02], [1.05, 0.02], [1.12, 0], [0, -0.02]], { color: '#1d5f86', kind: 'wet' }, 9); for (let i = 0; i < 7; i++) h.at(Math.cos(i * 0.9) * 1.25, 0.03, Math.sin(i * 0.9) * 1.25, i, () => h.board(0, 0, 0, 0.5, 0.07, 0.36, { color: '#cdeefa' }), 0.2); this.hole = new Mesh(h.build(), paint({ local: true })); this.hole.position.y = 41.03; this.hole.visible = false; g.add(this.hole); g.position.set(-128, 0, 520); return g;
    } }];
  }
  tick(dt: number, time: number, air: Air): void {
    const s = air.at('ice-opinions'), n = this.up > 0 ? 3 : s ? Math.max(s.n, this.p.log.on['ice-opinions']?.n ?? 0) : 0; this.up = Math.max(0, this.up - dt);
    this.cracks.forEach((c, i) => { c.visible = n > i; }); if (this.hole) this.hole.visible = this.up > 0;
    const f = this.body('ice-fish'); if (f) { const a = PEOPLE['ice-fish']!; f.position.y = this.up > 0 ? 41.1 + Math.min(1, (40 - this.up) * 2) * 0.35 + Math.sin(time * 5) * 0.1 : a[1]; f.rotation.x = this.up > 0 ? -1.1 : -0.66; }
  }
  happened(q: Quest, m: { say: string; n?: number }): void { if (q.id !== 'ice-opinions') return; const { g } = this.p, at: P3 = [-128, 41, 520]; if (m.say === 'n' || m.say === 'done') { g.ears.thunk(at, 1); g.ears.log(78, at, 0.7); g.ears.log(81, at, 0.5, 0.08); g.eye.jolt = Math.max(g.eye.jolt, 0.6); } if (m.say === 'done') { this.up = 40; g.ears.splash(at, 0.9); g.feet.splash({ x: -128, y: 41, z: 520 }, 0.8); } }
  button(): GripLook | null { const { me } = this.p; return this.p.step('ice-opinions') && me.inAir && !me.leaf && this.far([-128, 41, 520]) < 9 ? { label: W.belly, icon: 'tail', now: true } : null; }
}

/** It plays what the last beaver taught it, and then adds a beat, because it cannot help itself. */
export class Echo extends Show implements Act {
  private last = -1;
  tick(_dt: number, _time: number, air: Air): void {
    const at = PEOPLE.echo!, open = this.p.log.on['bored-echo'], done = this.p.log.done['bored-echo'];
    if (this.far(at) > 26 || (!open && !done && this.far(at) > 14) || (open && open.s > 0) || this.p.slapping()) { this.last = -1; return; }
    const beats = air.world.echo.beats, extra = beats.at(-1)! + 0.5, b = Door.beat(air, beats), all = [...beats, extra], i = all.findIndex((k) => b >= k && b < k + 0.22);
    if (i === this.last) return; this.last = i; if (i < 0) return;
    const from: P3 = [at[0] + 6, at[1] + 4, at[2] - 8]; if (i < beats.length) { this.p.g.ears.slap(from, 0.7, 'wood'); this.p.g.ears.log(50, from, 0.6); } else { this.p.g.ears.log(74, from, 0.5); this.p.g.ears.frog(from); }
  }
  meter(q: Quest, s: Step): Meter | null { return q.id === 'bored-echo' && s.do === 'leave' && !this.p.slapping() ? { k: 'dots', of: 5, n: Math.floor(this.p.n.get(q.id) ?? 0) } : null; }
}

/** The snoring cave. In she breathes, and you may walk. Out she breathes, and you hold on or go out the way you came. */
export const BREATH = { every: 5200, out: 2300 } as const;
const CAVE = PEOPLE['snore-vole']!, MOUTH = 6.4;
/** The cave runs from her bed out to the road, which is east. In its own frame that is forwards. */
const HIDE = [-1.7, 3.1] as const;
export class Snore extends Show implements Act {
  private readonly lamp = { x: CAVE[0] + 0.6, y: -99, z: CAVE[2] - 1.4, radius: 7, color: [1.5, 0.8, 0.36], phase: 0 } as Lamp;
  private streaks: Mesh[] = [];
  private leaf: Mesh | null = null;
  private asleep = 0;
  /** How far she has rolled over: 0 sitting up, 1 on her side. */
  private over = 0;
  private out = false;
  stands(): Stand[] {
    return [{ id: 'snore-cave-inside', at: CAVE, r: 75, lamps: [this.lamp], build: () => {
      const g = new Group(), k = new Kit(131), [x, y, z] = CAVE, floor = (side: number, out: number) => groundHeight(x + out, z - side) - y;
      k.at(x, y, z, Math.PI / 2, () => {
        for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) { const a = (i * Math.PI) / 8, out = -0.6 + j * 2, f = floor(0, out); k.rock(Math.cos(a) * 3.7, f + Math.sin(a) * 3.6 - 0.1, out, 1.5, 1.65, 1.55, stone, 4); if (i > 0 && i < 8) k.rock(Math.cos(a) * 3.8, f + Math.sin(a) * 3.9 + 0.95, out, 1.5, 0.85, 1.5, white, 4); }
        // An icicle or two for teeth.
        for (let i = 0; i < 9; i++) { const a = 0.5 + i * 0.27, f = floor(0, MOUTH); k.log([Math.cos(a) * 2.4, f + Math.sin(a) * 2.6, MOUTH], [Math.cos(a) * 2.35, f + Math.sin(a) * 2.6 - 0.45 - (i % 3) * 0.3, MOUTH], 0.11, 0.01, { color: '#dff4ff' }, 5); }
        // One stone to hide behind.
        k.rock(HIDE[0], floor(HIDE[0], HIDE[1]) + 0.4, HIDE[1], 0.8, 0.95, 0.5, { ...stone, moss: 0.4 }, 6);
        // She lives well: a bed in a walnut, a shelf, slippers, a rug and a night light.
        egg(k, 0, -0.06, 0, 0.62, 0.3, 0.78, { color: '#9a6238', kind: 'wood' }, 9); egg(k, 0, 0.08, 0, 0.5, 0.18, 0.64, { color: '#d9c4e6', kind: 'cloth' }, 9); egg(k, 0, 0.2, -0.42, 0.26, 0.1, 0.16, white, 7);
        k.turned([[0, 0.03], [1.5, 0.03], [1.55, 0], [0, -0.02]], { color: '#8a3a4a', kind: 'cloth' }, 18, 0, 0.02, 0.6); ring(k, 0, 0.05, 0.6, 1.2, 0.03, gold);
        k.board(-1.7, 1.15, -0.6, 1.2, 0.08, 0.42, cut); for (const [i, c] of ['#c4553a', '#4d6e8a', '#d9a441', '#6f8f4a'].entries()) k.board(-2.1 + i * 0.17, 1.36, -0.6, 0.13, 0.32 + (i % 2) * 0.06, 0.28, { color: c, kind: 'cloth' }); egg(k, -1.3, 1.29, -0.6, 0.11, 0.12, 0.11, '#c23727');
        for (const s of [-1, 1]) egg(k, 0.75 + s * 0.09, 0.08, 0.95, 0.07, 0.05, 0.14, '#d46a5a', 6);
        k.log([1.5, -0.3, 0.3], [1.5, 0.8, 0.3], 0.06, 0.05, dark, 6); k.lantern(1.5, 1.05, 0.3, 0.5, 0); k.board(1.9, 0.3, -0.7, 0.7, 0.7, 0.5, wood); egg(k, 1.9, 0.74, -0.7, 0.14, 0.12, 0.14, { ...fire, glow: 1 }, 7);
      });
      g.add(new Mesh(k.build(), paint()));
      const l = new Kit(132); egg(l, 0, 0, 0, 0.42, 0.03, 0.55, moss, 8); l.log([0, 0.02, 0.5], [0, 0.04, 0.72], 0.02, 0.012, dark, 4); this.leaf = new Mesh(l.build(), paint({ local: true })); g.add(this.leaf);
      for (let i = 0; i < 10; i++) { const m = new Mesh(new PlaneGeometry(0.05, 1.6), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, side: DoubleSide, depthWrite: false })); m.rotation.set(-Math.PI / 2, 0, Math.PI / 2); this.streaks.push(m); g.add(m); }
      return g;
    } }];
  }
  /** 0 to 1 while she breathes out. */
  private blow(now: number): number { const t = ((now % BREATH.every) + BREATH.every) % BREATH.every; return this.asleep > 0 ? 0 : t < BREATH.out ? Math.sin((t / BREATH.out) * Math.PI) : 0; }
  private inside(at: Vector3): boolean { return Math.abs(at.z - CAVE[2]) < 3.6 && at.x > CAVE[0] - 1.5 && at.x < CAVE[0] + MOUTH + 3.5 && Math.abs(at.y - CAVE[1]) < 5; }
  private hidden(at: Vector3): boolean { const out = at.x - CAVE[0] - HIDE[1]; return Math.abs(CAVE[2] - at.z - HIDE[0]) < 1 && out > 0.2 && out < 1.9; }
  before(dt: number): void {
    const { me, g } = this.p, k = this.blow(this.p.now); if (!this.inside(me.at) || me.state !== 'free') return;
    if (k < 0.1) { this.out = false; return; }
    if (me.holding !== null) { me.holding = Math.min(me.holding, 1.1); return; }
    if (this.hidden(me.at)) return;
    const push = k * 9.5 * dt, [x, z] = g.town.walk.slide(me.at.x + push, me.at.z, me.at.y); me.at.x = x; me.at.z = z; me.at.y = Math.max(me.at.y, g.town.walk.floor(x, z, me.at.y + 0.6).y);
    if (!this.out && k > 0.5) { this.out = true; g.ears.voice(g.p3(me.at), 'yelp'); }
  }
  tick(dt: number, time: number, air: Air): void {
    const near = this.far(CAVE) < 40, k = this.blow(air.now), v = this.body('snore-vole'); this.asleep = Math.max(0, this.asleep - dt);
    this.lamp.y = near ? CAVE[1] + 1.1 : -99;
    this.over += ((this.asleep > 0 ? 1 : 0) - this.over) * (1 - Math.exp(-3 * dt)); const o = this.over;
    // The valley sets her upright again every frame, so all of her is said here.
    if (v) { v.rotation.y = Math.PI / 2; v.rotation.z = lerp(0.1, 1.42, o); v.position.z = CAVE[2] - 0.26 * o; const s = 0.44 * (1 + (this.asleep > 0 ? 0.04 * Math.sin(time * 1.5) : 0.34 * (1 - k) - 0.1)); v.scale.set(s, s, s); v.position.y = CAVE[1] + 0.22 + 0.16 * o; }
    // From the rug to her nose.
    if (this.leaf) { this.leaf.position.set(CAVE[0] + lerp(0.9, 0.2, o), CAVE[1] + lerp(0.12, 0.5, o) + 0.3 * Math.sin(o * Math.PI), CAVE[2] + lerp(0.9, 0.2, o)); this.leaf.rotation.set(0.1 * o, 0.9 * o, -0.75 * o); this.leaf.scale.setScalar(lerp(1, 0.62, o)); }
    this.streaks.forEach((m, i) => { const u = (time * 1.9 + i * 0.37) % 1; m.visible = k > 0.05; m.position.set(CAVE[0] + u * (MOUTH + 3), CAVE[1] - 0.2 + (i % 4) * 0.55, CAVE[2] + Math.sin(i * 5.1) * 2); (m.material as MeshBasicMaterial).opacity = 0.5 * k; });
    const t = ((air.now % BREATH.every) + BREATH.every) % BREATH.every, was = (((air.now - dt * 1000) % BREATH.every) + BREATH.every) % BREATH.every;
    if (near && !this.asleep && t < was) { this.p.g.ears.bonk(CAVE, 6); this.p.g.ears.voice(CAVE, 'sneeze'); this.p.g.ears.creak(CAVE, 0.9); this.talk('snore-vole', W.snore, 1.8, 1.2); }
  }
  happened(q: Quest, m: { say: string }): void { if (q.id === 'big-snore' && m.say === 'done') { this.asleep = 60; this.p.g.ears.voice(CAVE, 'huh'); } }
  button(): GripLook | null { const { me } = this.p; return this.inside(me.at) && me.state === 'free' && !me.inAir && !this.asleep && this.p.step('big-snore') ? { label: W.holdOn, icon: 'tail', now: this.blow(this.p.now) > 0.05, charge: me.holding === null ? undefined : 1 } : null; }
  press(): boolean { const { me } = this.p; if (!this.inside(me.at) || me.state !== 'free' || me.inAir || this.asleep) return false; me.holding = 0; me.sitting = false; return true; }
}

/** Which way the hive's door looks, and which way the road comes. */
const DOOR = new Vector3(0.993, 0, 0.117), ROADWARDS = new Vector3(0.707, 0, -0.707), HOME = new Vector3(...HIVE), SILL = HOME.clone().addScaledVector(DOOR, 0.66).add(new Vector3(0, -0.18, 0));
const ROOT = here('great-maple/start'), BEES = 9, QUEUE = 1.9, EACH = 0.4, LAST = 1.1, MOVED_IN = QUEUE + EACH * BEES + LAST;
/** The swarm. When you walk on and on, your feet want to run. At the maple they line up in front of a hive, as slowly as they came, and go in one by one. */
export class Bees extends Show implements Act {
  private walked = 0;
  private readonly bees: Mesh[] = [];
  private hive: Mesh | null = null;
  private door: Mesh | null = null;
  private halo: Sprite | null = null;
  private readonly lamp = { x: SILL.x, y: -99, z: SILL.z, radius: 7, color: [1.5, 0.86, 0.3], phase: 0 } as Lamp;
  /** Seconds since they left you for the hive, or -1. */
  private t = -1;
  private readonly from: Vector3[] = [];
  private resting = '';
  private was = '';
  private inside = 0;
  private lit = 0;
  private bump = 0;
  /** Until when the picture is ours. It is over sooner when you let go and walk on. */
  private look = -1;
  /** Until when a swarm that comes to rest here is the one I brought. */
  private mine = -1;
  private idle = false;
  private wait = -1;
  private readonly voice = new Vector3();
  stands(): Stand[] {
    return [{ id: 'maple-hive', at: HIVE, r: 95, lamps: [this.lamp], build: () => {
      const g = new Group(), k = new Kit(151), straw = { color: '#d9a748', kind: 'cloth' } as const, band = { color: '#a9742c', kind: 'cloth' } as const;
      // A straw hive, rope over rope, on a round board. It hangs from the branch.
      k.turned([[0, 0.78], [0.2, 0.74], [0.4, 0.58], [0.55, 0.32], [0.62, 0], [0.6, -0.36], [0.52, -0.5], [0, -0.5]], straw, 16);
      for (const [y, r] of [[0.62, 0.36], [0.42, 0.5], [0.2, 0.585], [-0.04, 0.625], [-0.27, 0.61]] as const) ring(k, 0, y, 0, r, 0.045, band);
      k.turned([[0, -0.46], [0.86, -0.46], [0.88, -0.52], [0.84, -0.58], [0, -0.58]], cut, 18);
      k.log([0, 0.74, 0], [0, 2.75, 0], 0.035, 0.035, rope, 6); ring(k, 0, 0.82, 0, 0.07, 0.03, rope);
      this.hive = new Mesh(k.build(), paint({ local: true })); this.hive.position.copy(HOME); g.add(this.hive);
      const frame = new Kit(152); ring(frame, 0, 0, 0, 0.25, 0.06, dark); const rim = new Mesh(frame.build(), paint({ local: true })), way = Math.atan2(DOOR.x, DOOR.z);
      rim.rotation.order = 'YXZ'; rim.rotation.set(Math.PI / 2, way, 0); rim.position.set(DOOR.x * 0.67, -0.17, DOOR.z * 0.67);
      this.door = new Mesh(new CircleGeometry(0.25, 20), new MeshBasicMaterial({ color: '#1a120c' })); this.door.rotation.y = way; this.door.position.set(DOOR.x * 0.68, -0.17, DOOR.z * 0.68);
      this.halo = glow('#ffc65a', 2.4, 0); this.halo.position.set(DOOR.x * 0.85, -0.17, DOOR.z * 0.85); this.hive.add(rim, this.door, this.halo);
      const b = new Kit(153); bee(b, 0, 0, 0);
      const body = b.build(), look = paint({ local: true }); for (let i = 0; i < BEES; i++) { const m = new Mesh(body, look); m.visible = false; this.bees.push(m); g.add(m); }
      return g;
    } }];
  }
  private readonly spot = new Vector3();
  /** Place number s in the line. 0 is the doorstep, and below that they are on their way in. */
  private place(s: number, time: number, i: number): Vector3 {
    const out = s >= 0 ? 0.3 + s * 0.46 : 0.3 + s * 0.55;
    return this.spot.copy(SILL).addScaledVector(DOOR, out).add(new Vector3(0, Math.max(0, s) * -0.05 + (s >= 0 ? 0.045 * Math.sin(time * 5 + i * 1.9) : 0), 0));
  }
  tick(dt: number, time: number): void {
    const { p } = this, d = p.props.all.get('the-bees'); if (d) this.follow(d);
    if (!this.hive || !this.door || !this.halo) return;
    const mark = p.world.marks.bees, first = (mark?.n ?? 0) <= 1, on = this.t >= 0;
    if (on) this.t += dt;
    const t = this.t, moving = on && t < MOVED_IN + 0.3;
    let count = 0;
    this.bees.forEach((m, i) => {
      if (moving) {
        const last = i === BEES - 1, goes = QUEUE + EACH * i + (last ? LAST : 0), q = Math.max(0, Math.min(BEES, (t - QUEUE) / EACH)), ahead = Math.floor(q) + smoothstep(0.3, 1, q % 1), s = last ? (t < goes ? Math.max(0, i - ahead) : -(t - goes) / EACH) : i - ahead;
        const k = smoothstep(0, 1, (t - i * 0.07) / 1.35), at = this.place(Math.max(-1, s), time, i), a = this.from[i]!;
        if (s <= -1) { m.visible = false; count++; return; }
        m.visible = true; m.position.set(lerp(a.x, at.x, k), lerp(a.y, at.y, k) + Math.sin(k * Math.PI) * 0.9, lerp(a.z, at.z, k));
        // The last one turns round to you first.
        const thanks = last && t > QUEUE + EACH * i && t < goes; m.rotation.y = thanks ? Math.atan2(p.g.stage.camera.position.x - m.position.x, p.g.stage.camera.position.z - m.position.z) : Math.atan2(-DOOR.x, -DOOR.z); if (thanks) m.position.y += Math.abs(Math.sin(time * 8)) * 0.16;
        m.rotation.z = Math.sin(time * 31 + i) * 0.12; m.scale.setScalar(1.35 * (s < 0 ? 1 + s * 0.45 : 1));
      } else {
        // Two or three are always out for a look round, once somebody has shown them the way.
        m.visible = this.lit > 0.9 && i < 3; if (!m.visible) return;
        const a = time * (0.7 + i * 0.13) + i * 2.1, r = 1.25 + 0.3 * Math.sin(time * 0.6 + i); m.position.set(HOME.x + Math.cos(a) * r, HOME.y - 0.1 + i * 0.3 + 0.18 * Math.sin(time * 1.9 + i), HOME.z + Math.sin(a) * r); m.rotation.set(0, -a, Math.sin(time * 31 + i) * 0.12); m.scale.setScalar(1.2);
      }
    });
    if (moving && count > this.inside) { this.inside = count; this.bump = 1; p.g.ears.log([50, 54, 57, 62, 66, 69, 74, 78, 81][count - 1]!, [SILL.x, SILL.y, SILL.z], 0.6); if (count === BEES) p.g.ears.chord(0.7); }
    const want = moving && first ? count / BEES : mark && !(first && time < this.wait) ? 1 : 0; this.lit += (want - this.lit) * Math.min(1, dt * 4); this.bump = Math.max(0, this.bump - dt * 3.2);
    this.hive.rotation.set(0.05 * this.bump * Math.sin(time * 22), 0, 0.02 * Math.sin(time * 0.9)); this.hive.scale.set(1 + 0.07 * this.bump, 1 - 0.06 * this.bump, 1 + 0.07 * this.bump);
    (this.door.material as MeshBasicMaterial).color.set('#1a120c').lerp(AMBER, this.lit); this.halo.material.opacity = 0.75 * this.lit; this.lamp.y = this.lit > 0.05 ? SILL.y : -99;
  }
  /** Where the room says the swarm is: with somebody, or left at the maple by whoever walked it there. */
  private follow(d: Drawn): void {
    const s = d.v.now, near = s.s === 'rest' && Math.hypot(s.at[0] - ROOT[0], s.at[2] - ROOT[2]) < 12.5;
    // Walked there or chased there, they move in. Whoever comes by later finds them at home.
    if (near && this.was !== 'rest') { this.t = this.was ? 0 : MOVED_IN + 1; this.inside = this.was ? 0 : BEES; if (this.p.time < this.mine) this.look = this.p.time + MOVED_IN + 2.2; this.resting = JSON.stringify(s); this.from.length = 0; for (let i = 0; i < BEES; i++) this.from.push(new Vector3(Math.sin(i * 2.4) * 0.66, 1 + i * 0.096, Math.cos(i * 2.4) * 0.66).applyAxisAngle(UP, d.group.rotation.y).add(d.group.position)); }
    this.was = s.s;
    if (this.t >= 0 && JSON.stringify(s) !== this.resting) { this.t = -1; this.resting = ''; }
    if (this.t >= 0) { d.group.visible = false; this.voice.copy(SILL).add(new Vector3(0, -0.2, 0)); } else this.voice.copy(d.at);
  }
  where(who: string): Vector3 | null { return who === 'bees' && this.voice.lengthSq() ? this.voice : null; }
  happened(q: Quest, m: { say: string }): void { if (q.id === 'bees' && m.say === 'done') { this.mine = this.p.time + 6; if (this.t >= 0 && this.t < 1) this.look = this.p.time + MOVED_IN + 2.2; this.wait = this.p.time + 1.5; this.idle = false; } }
  shot(tall: boolean): Shot | null {
    if (this.p.time > this.look || this.t < 0 || !this.hive || this.p.me.at.distanceTo(HOME) > 24) return null;
    // From low on the road: the hive, the line in front of it, and you underneath, looking up.
    return { at: HOME.clone().addScaledVector(ROADWARDS, tall ? 9.5 : 7.6).add(new Vector3(tall ? 1.6 : 1, -2.9, tall ? 1.4 : 0.8)), to: HOME.clone().addScaledVector(DOOR, tall ? 1.3 : 0.7).add(new Vector3(0, tall ? -1.3 : -1.5, 0)), hold: 2.2, wide: tall ? 4 : 0 };
  }
  before(dt: number, axis: { x: number; y: number }): void {
    const { p } = this, push = Math.hypot(axis.x, axis.y) > 0.3; if (!push) this.idle = true; else if (this.idle && this.t > 1) this.look = -1;
    if (!p.hands.some((d) => d.v.kind === 'bees')) { this.walked = 0; return; }
    this.walked = Math.hypot(axis.x, axis.y) > 0.3 ? this.walked + dt : Math.max(0, this.walked - dt * 4); p.me.pace = Math.min(5.8, 2.9 + Math.max(0, this.walked - 1.2) * 0.62);
  }
  meter(q: Quest): Meter | null { return q.id === 'bees' && this.walked > 0.4 ? { k: 'bar', n: clamp(this.walked / 3.8), of: W.feet } : null; }
}

/** A plank over the hole in the Old Dam, with a toad the size of a stove on the far end. */
export class Seesaw extends Show implements Act {
  private high = 0;
  private until = -1;
  tick(dt: number, time: number, air: Air): void {
    const t = this.body('stove-toad'); if (!t) return;
    const s = air.at('see-saw'), n = s ? s.n : 0, want = time < this.until ? 0 : n > 0.3 ? Math.min(1, n / 3) : 0; this.high += (want - this.high) * Math.min(1, dt * (want > this.high ? 1.6 : 7));
    t.position.y = PEOPLE['stove-toad']![1] + this.high * 1.9; t.rotation.x = -this.high * 0.35;
  }
  happened(q: Quest, m: { say: string }): void {
    if (q.id !== 'see-saw' || m.say !== 'done') return;
    // He wakes, he sits down again, and whoever is on the other end finds out why that was a mistake.
    const { g, me } = this.p; this.until = this.p.time + 6; g.cues.at(g.link.beat + 0.6, () => { const at = PEOPLE['stove-toad']!; g.ears.whomp(at, 1); g.eye.jolt = 1.2; this.talk('stove-toad', W.toad, 4, 2.6); if (this.far(here('dam-gap/start')) < 4 && me.state === 'free' && !me.inAir) { me.hop(17); g.ears.voice(g.p3(me.at), 'yelp'); } });
  }
}
