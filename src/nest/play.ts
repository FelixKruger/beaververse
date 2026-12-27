// What happens at the nest, for whoever is playing: biting, being wound up, standing there, reaching in, blowing, and jumping back down.
import { Group, Mesh, Raycaster, Vector2, Vector3 } from 'three';
import type { Game } from '../game/game.ts';
import type { Interest } from '../game/interest.ts';
import type { Shot } from '../play/eye.ts';
import type { Other } from '../play/others.ts';
import type { Mode } from '../../shared/protocol.ts';
import type { GripLook } from '../ui/grip.ts';
import type { Tag } from '../ui/contract.ts';
import { curve, Kit } from '../engine/kit.ts';
import { clamp, lerp, smoothstep } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import { U } from '../engine/uniforms.ts';
import { asGiant, asSmall, atNest, BREATH, breathLift, fallPoint, fromNest, HOLLOW, LANDING, LIP, NAN_AT, NEST, nestAngle, nestPoint, pawHeight, PAW_WIDE, PERCH, PERCH_Y, REEL, REEL_TIME, reelAt, SCALE, standFor, THREAD } from '../../shared/nest.ts';
import { groundHeight } from '../../shared/plan.ts';
import { STEPS, wildWater, zoneAt } from '../../shared/wilds.ts';
import type { P3 } from '../../shared/plan.ts';
import { Held } from './held.ts';
import type { Nest } from './nest.ts';
import { NEST_WORDS as W } from './words.ts';
import { breathLeaves } from './breath.ts';
import { MakersLights } from './makers-lights.ts';
import { Strokes } from './strokes.ts';
import { Thread } from './thread.ts';
import { biscuit } from './weave.ts';

const V = (p: Readonly<P3>) => new Vector3(...p);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const asXZ = (x: number, z: number): [number, number] => { const p = asSmall([x, 0, z]); return [p[0], p[2]]; };
/** Feet to teeth, on a hanging beaver. */
const HANG = 1.03;
/** Metres from the lip that a paw comes, leaning all the way over. */
const REACH = 1.95;
const STEP_NOTES = [57, 59, 62, 64, 66, 69, 71, 74, 76, 78];
/** Seconds from your own shoulder to where you are as small as everybody. */
const LEAP = 1.2;
const SPOT = new Vector2(), TIP_UP = new Vector3(0.015, 0.4, 0.03), NAN_ANGLE = nestAngle(NAN_AT[0], NAN_AT[2]);

interface Up { do: 'up'; t: number; from: number; was: Vector3 }
interface Pop { do: 'pop'; t: number; a: Vector3; b: Vector3 }
interface Lean { do: 'lean'; t: number; x: number; z: number; press: number; puff: number; hold: boolean; a: number; lean: number; idle: number; tx: number; tz: number; aimed: boolean; /** Straight on over the edge as soon as the paw is out. */ leap: boolean; /** Palm up, for somebody down there. */ open: boolean }
interface In { do: 'in'; t: number; from: Vector3; to: P3; cam: Vector3 | null; seen: Vector3 | null; plain: boolean; yaw: number }

export class NestPlay {
  private readonly g: Game;
  readonly nest: Nest;
  act: Up | Pop | Lean | In | null = null;
  /** The biscuit over the pond, as big as your head, with a bell on it. */
  private readonly bait = new Group();
  private readonly string = new Thread(0.0095, 1.9);
  readonly strokes = new Strokes();
  private readonly blown = breathLeaves();
  private readonly lights = new MakersLights();
  private lightsAt = 0;
  /** Until when the words about holding a paw out stay. */
  private saidOpen = 0;
  readonly held: Held;
  private bob = 0;
  private near = 99;
  private readonly end = new Vector3();
  private readonly paw = new Vector3();
  private readonly mouthAt = new Vector3();
  private readonly over = new Vector3();
  private readonly pointer = { x: 0, y: 0, down: false, touch: false };
  private gust: { x: number; z: number; a: number; t: number; power: number } | null = null;
  private says: { text: string; until: number } | null = null;
  private zoom = 0;
  private size = 1;
  private calm: Vector3 | null = null;
  private rubAt = 0;
  /** Seconds since falling out of the clouds, or null once on the ground. */
  private fallen: number | null = null;
  private readonly ray = new Raycaster();

  constructor(game: Game, nest: Nest) {
    this.g = game; this.nest = nest; this.held = new Held(game);
    const kit = new Kit(3), red = { color: '#d4261c', kind: 'cloth', vary: 0.04 } as const;
    biscuit(kit, [0, 0, 0], 0.27, Math.PI / 2, 0.3);
    // A bow, because it is a present, and a bell, because she does not see very well.
    for (const s of [1, -1]) {
      kit.tube(curve([[0, 0.24, 0.02], [0.1 * s, 0.33, 0.03], [0.17 * s, 0.29, 0.02], [0.1 * s, 0.23, 0.03], [0, 0.24, 0.02]], 5), (t) => 0.02 * (0.6 + Math.sin(t * Math.PI)), red, 6);
      kit.tube(curve([[0, 0.24, 0.02], [0.05 * s, 0.13, 0.07], [0.085 * s, 0.03, 0.075]], 4), 0.014, red, 5);
    }
    kit.turned([[0, 0.03], [0.05, 0.002], [0.056, 0], [0.042, 0.012], [0.03, 0.045], [0.018, 0.072], [0, 0.075]], { color: '#d9a748', kind: 'brass', vary: 0.02 }, 14, 0.12, 0.12, 0.06);
    const mesh = new Mesh(kit.build(), paint({ local: true, doubleSided: true })); mesh.castShadow = true;
    this.bait.add(mesh); this.bait.name = 'bait';
    game.town.group.add(this.bait, this.string.mesh, this.blown, this.lights.mesh);
    void game.stage.prepare(this.lights.mesh); nest.only = () => [this.lights.mesh];
    void game.stage.prepare(this.blown);
    void game.stage.prepare(this.bait); void game.stage.prepare(this.string.mesh);
    nest.guests = () => { const out = game.others.atNest(); if (this.here || this.act?.do === 'pop') out.push(game.beaver.group); return [...out, ...this.held.giants()]; };
    nest.private = () => [game.beaver.group, ...this.held.giants(), game.light.group, this.string.mesh, this.bait, game.town.wild.grass, ...game.others.atNest()];
    game.town.breath = (x, z) => this.liftAt(x, z);
    const canvas = game.stage.gl.domElement;
    const at = (e: PointerEvent) => { this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.touch = e.pointerType === 'touch'; if (this.act?.do === 'lean') this.act.aimed = true; };
    canvas.addEventListener('pointermove', at);
    canvas.addEventListener('pointerdown', (e) => { this.pointer.down = true; at(e); const a = this.leaning, p = a && a.t > 0.6 ? this.touch() : null; if (a && a.t > 0.6 && (!p || Math.abs(p.x) > 420 || p.z < -170 || p.z > 760)) this.standUp(); });
    for (const t of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(t, () => { this.pointer.down = false; });
  }

  /** Up in the treetop, on my own feet or leaning in. */
  get here(): boolean { const { at } = this.g.me; return this.act?.do !== 'up' && this.g.phase === 'town' && atNest(at.x, at.y, at.z); }
  /** Close to the biscuit, in the water. */
  get baited(): boolean { return this.near < 6 && this.g.me.inWater; }
  /** Between the bite and the grass nothing else may talk. */
  get aloft(): boolean { return !!this.act || this.held.active || this.here; }
  get leaning(): Lean | null { return this.act?.do === 'lean' ? this.act : null; }

  // ---- what is pressed

  /** The tail button. True if it meant something up here. */
  press(): boolean {
    const a = this.act;
    if (!a && this.held.press()) return true;
    if (a?.do === 'lean') { if (a.open) { a.open = false; this.held.takeBack(); return true; } if (this.someone(a)) { a.open = true; this.saidOpen = a.t + 9; void this.held.reachOut(); this.g.ears.leafOpen(this.g.p3(this.paw)); return true; } a.hold = true; return true; }
    if (a) return true;
    if (this.canBite) { this.bite(); return true; }
    if (this.canReach) { this.reachIn(); return true; }
    return false;
  }
  release(): boolean {
    const a = this.act;
    if (a?.do !== 'lean' || !a.hold) return false;
    a.hold = false;
    if (a.puff > 0.18) this.blow(a); else a.puff = 0;
    return true;
  }
  jump(): boolean {
    const a = this.act;
    if (!a && this.held.jump()) return true;
    if (a?.do === 'up') { if (a.t > REEL.tug + 0.8 && a.t < REEL.tug + REEL.up) this.letGo(); return true; }
    if (a?.do === 'lean') { this.jumpIn(a.x, a.z); return true; }
    if (a) return true;
    // First the paw goes in, then the rest.
    if (this.canReach) { this.reachIn(); if (this.leaning) this.leaning.leap = true; return true; }
    return false;
  }
  button(): GripLook | null {
    const a = this.act;
    if (a?.do === 'lean' && (a.open || this.someone(a))) return { label: a.open ? W.takeBack : W.holdOut, icon: 'tail', now: true };
    if (a?.do === 'lean') return { label: W.blow, icon: 'tail', now: true, charge: a.hold ? a.puff : undefined };
    if (a) return { label: '', icon: 'none' };
    const held = this.held.label;
    if (held) return { label: held === 'down' ? W.down : W.up, icon: 'drop', now: true };
    if (this.canBite) return { label: W.bite, icon: 'tail', now: true };
    return this.canReach ? { label: W.reach, icon: 'tail', now: true } : null;
  }
  get jumpLabel(): string | null { const a = this.act; return a?.do === 'in' || this.held.state === 'out' ? '' : !a && this.held.throws ? W.throwMe : a?.do === 'lean' ? W.jumpIn : a?.do === 'up' && a.t > REEL.tug + 0.8 && a.t < REEL.tug + REEL.up ? W.letGo : null; }

  /** Somebody small, close to where my paw is. */
  private someone(a: Lean): Other | null { let best: Other | null = null, d = 58; for (const o of this.g.others.all.values()) { if (o.person.place || atNest(o.at.x, o.at.y, o.at.z)) continue; const q = Math.hypot(o.at.x - a.x, o.at.z - a.z); if (q < d) { d = q; best = o; } } return best; }
  private get canBite(): boolean { const { me, phase } = this.g; return phase === 'town' && !this.act && me.state === 'free' && !me.carrying && !me.leaf && !me.diving && this.near < THREAD.bite; }
  private get canReach(): boolean { const { me } = this.g; return this.here && !this.act && me.state === 'free' && !me.inAir; }

  /** What is offered here, or null if this is not my business. */
  interests(): Interest[] | null {
    // Said once. After that it would only lie on the town.
    if (this.leaning && this.leaning.t > 8 && !(this.leaning.open && this.leaning.t < this.saidOpen)) return [];
    if (this.leaning) return [{ id: 'nest-up', kind: 'seat', at: V(nestPoint(this.leaning.a - 0.62, LIP.r - 0.2, 0)), r: 60, text: (this.leaning.open ? W.holding : W.leaning)(this.pointer.touch || matchMedia('(pointer: coarse)').matches), choices: [{ id: 'up', label: W.standUp }], pick: () => this.standUp() }];
    if (this.act || this.held.active) return [];
    if (this.canBite) return [{ id: 'bait', kind: 'seat', at: this.bait.position.clone(), r: 3, weight: 2, text: W.bait, choices: [{ id: 'bite', label: W.bite }], pick: () => this.bite() }];
    if (!this.here) return null;
    return this.canReach ? [{ id: 'nest', kind: 'seat', at: new Vector3(NEST[0], PERCH_Y, NEST[2]), r: 9, text: W.nest, small: W.nestSmall, choices: [{ id: 'reach', label: W.reach }], pick: () => this.reachIn() }] : [];
  }

  // ---- up

  bite(): void {
    const { me, ears } = this.g;
    if (this.act) return;
    this.g.dismiss();
    this.g.ui.line('');
    this.act = { do: 'up', t: 0, from: this.bait.position.y, was: me.at.clone() };
    this.mouthAt.copy(this.bait.position);
    me.hold('hook');
    ears.bell(this.g.p3(this.bait.position), 0.35); ears.thunk(this.g.p3(this.bait.position), 0.4); ears.voice(this.g.p3(me.at), 'huh');
    this.g.note('bite'); this.g.done('bait');
    this.nest.nan.feel('winding');
    // While she winds, somebody big gets ready.
    void this.held.make();
  }
  private letGo(): void {
    const { me } = this.g, { x, y, z } = me.at, { nan } = this.nest;
    this.act = null; nan.feel('fishing'); nan.tipTo = nan.look = null;
    me.dropIn(x, y, z, me.yaw, 1); this.g.ears.voice([x, y, z], 'yelp');
  }
  /** Where the end of her thread is on the way up, in the nest's own metres. */
  private threadEnd(t: number, from: number): Vector3 {
    const y = reelAt(t, from), u = clamp((t - REEL.tug - REEL.up) / REEL.swing), nose = this.nest.nan.before(lerp(0.4, 0.3, smoothstep(0, 1, (t - REEL.tug - REEL.up - REEL.swing) / REEL.look)));
    return this.end.set(...asSmall([THREAD.x, y, THREAD.z])).lerp(nose, smoothstep(0, 1, u));
  }
  private tipOver(e: Vector3): Vector3 { return this.over.copy(e).add(TIP_UP); }

  private arrive(): void {
    const { me, eye, ears } = this.g, { nan } = this.nest, a = nan.before(0.3), b = V(LANDING).setY(PERCH_Y + HANG + 0.24), at = this.g.p3(a);
    this.act = { do: 'pop', t: 0, a, b };
    me.place(LANDING[0], PERCH_Y, LANDING[2], nestAngle(LANDING[0], LANDING[2]) + Math.PI);
    me.hold('hook'); this.size = 1 / SCALE;
    nan.feel('startled'); this.g.moved();
    eye.yaw = me.yaw; eye.pitch = 0.6; eye.cut();
    ears.bell(at, 0.5); ears.heap(at); ears.voice(at, 'yelp');
  }

  // ---- reaching in

  reachIn(): void {
    const { me } = this.g;
    if (!this.here) return;
    this.g.dismiss(); this.g.ui.line('');
    const a = nestAngle(me.at.x, me.at.z), p = asGiant(nestPoint(a, HOLLOW * 0.62)), x = clamp(p[0], -320, 320), z = clamp(p[2], -40, 640);
    this.act = { do: 'lean', t: 0, x, z, press: 0, puff: 0, hold: false, a, lean: 0, idle: 0, tx: x, tz: z, aimed: false, leap: false, open: false };
    void this.held.make();
    me.hold('lean');
    this.g.note('reach'); this.g.done('reached');
  }
  standUp(): void {
    const { me } = this.g, a = this.leaning;
    if (!a) return;
    const at = nestPoint(a.a, HOLLOW + 0.5, PERCH.y);
    this.act = null; this.g.sendReach(null); this.held.takeBack();
    me.place(at[0], PERCH_Y, at[2], a.a + Math.PI);
    this.g.eye.yaw = me.yaw; this.g.dismiss(); this.g.dismissed.set('nest', this.g.clock + 5);
  }
  private blow(a: Lean): void {
    const { ears, me } = this.g, power = clamp(a.puff), r = 0.35 + 0.35 * a.lean, mouth = asGiant([me.at.x - Math.sin(a.a) * r, 0, me.at.z - Math.cos(a.a) * r]);
    const way = Math.atan2(a.x - mouth[0], a.z - mouth[2]);
    a.puff = -power; this.gustFrom(mouth[0], mouth[2], way, power);
    this.g.sendGust(mouth[0], mouth[2], way, power);
    ears.cloud(this.g.p3(me.at)); ears.leafOpen(this.g.p3(this.paw)); ears.heap(this.g.p3(this.paw)); this.g.note('blow');
  }
  /** A breath begins, mine or somebody else's. */
  gustFrom(x: number, z: number, a: number, power: number): void { this.gust = { x, z, a, t: 0, power }; }
  /** Metres a second that a breath lifts whoever hangs under a leaf here. */
  liftAt(x: number, z: number): number { const w = this.gust; return w ? breathLift(w, x, z) : 0; }

  // ---- down

  jumpIn(x: number, z: number): void {
    const { me, ears } = this.g, lean = this.leaning, side = lean?.a ?? nestAngle(me.at.x, me.at.z), spot = this.held.offer(x, z, side, lean?.lean ?? 0.6);
    this.g.dismiss(); this.g.ui.line(''); this.g.sendReach(null); this.held.takeBack();
    // Off your own shoulder, already smaller than a moment ago.
    const from = V(nestPoint(side - 0.3, LIP.r - 0.02, 0.5)), yaw = side + Math.PI;
    this.act = { do: 'in', t: 0, from, to: spot ?? fallPoint(x, z), cam: null, seen: null, plain: !spot, yaw };
    me.place(from.x, from.y, from.z, yaw); me.hold('air'); me.yaw = yaw; this.size = 0.4;
    ears.voice(this.g.p3(from), 'effort'); this.g.note('jump-in'); this.g.done('jumped-in');
  }

  // ---- every frame

  before(dt: number, axis: { x: number; y: number }): void {
    const { me, town, phase } = this.g, a = this.act;
    this.held.before(dt, axis);
    // A biscuit on a thread, just out of the water, wherever the wave is.
    this.bob += dt;
    const jig = Math.max(0, Math.sin(this.bob * 0.9)) ** 9, water = town.pond?.surface(THREAD.x, THREAD.z) ?? 0.7;
    this.bait.position.set(THREAD.x + 0.05 * Math.sin(this.bob * 0.8), lerp(THREAD.y, water + 0.5, 0.25) + 0.07 * Math.sin(this.bob * 1.7) + 0.24 * jig, THREAD.z + 0.05 * Math.cos(this.bob * 0.66));
    this.bait.rotation.set(0.1 * Math.sin(this.bob * 1.3), this.bob * 0.35, 0.09 * Math.sin(this.bob * 1.1) + 0.3 * jig * Math.sin(this.bob * 19));
    this.near = phase === 'town' ? Math.hypot(me.at.x - THREAD.x, me.at.z - THREAD.z, (me.at.y + 0.7 - this.bait.position.y) * 0.7) : 99;
    // Swimming right into it is a yes.
    if (this.canBite && this.near < 1 && me.speed > 0.8) this.bite();
    me.brisk = this.here ? 0.36 : 1;
    if (!a) return;
    a.t += dt;
    if (a.do === 'up') this.stepUp(a, dt);
    else if (a.do === 'pop') this.stepPop(a);
    else if (a.do === 'lean') this.stepLean(a, dt, axis);
    else this.stepIn(a);
  }

  private stepUp(a: Up, dt: number): void {
    const { me, eye, stage } = this.g, { nan } = this.nest, e = this.threadEnd(a.t, a.from), w = asGiant(this.g.p3(e)), was = me.at.clone(), first = smoothstep(0, 0.4, a.t), swing = REEL.tug + REEL.up;
    me.at.set(lerp(a.was.x, w[0], first), lerp(a.was.y, w[1] - HANG, first), lerp(a.was.z, w[2], first));
    me.vel.copy(me.at).sub(was).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 6);
    // First it looks where it came from, then at whoever has the other end.
    const [nx, , nz] = asGiant(NAN_AT);
    me.yaw = a.t < swing ? Math.PI * 0.86 + 0.5 * Math.sin(a.t * 0.55) : Math.atan2(nx - me.at.x, nz - me.at.z); me.mode = 'hook';
    eye.carry(me.at.clone().sub(was));
    stage.picture.grade.cloud = Math.max(smoothstep(swing - 0.55, swing + 0.05, a.t) * (1 - smoothstep(swing + 0.6, swing + 1.8, a.t)), smoothstep(REEL_TIME - 0.3, REEL_TIME, a.t));
    if (a.t > swing - 0.2) nan.tipTo = this.tipOver(e);
    nan.look = a.t > swing ? e : null;
    if (a.t > REEL_TIME) this.arrive();
  }

  private stepPop(a: Pop): void {
    const { me, stage, ears, eye, save } = this.g, { nan } = this.nest, t = a.t, grow = smoothstep(0, 0.42, t), back = 1 + 0.45 * Math.exp(-6 * t) * Math.sin(t * 17), set = smoothstep(2.1, 2.75, t), home = nestAngle(LANDING[0], LANDING[2]) + Math.PI;
    this.size = Math.max(1 / SCALE, grow) * (t > 0.3 ? back : 1);
    this.end.copy(a.a).lerp(a.b, smoothstep(0.02, 0.5, t));
    this.end.y += 0.05 * Math.sin(t * 5) * Math.exp(-t) - set * 0.24;
    me.at.set(this.end.x, this.end.y - HANG * this.size, this.end.z); me.mode = t < 2.5 ? 'hook' : 'stand';
    const her = Math.atan2(NAN_AT[0] - a.b.x, NAN_AT[2] - a.b.z); me.yaw = her + wrap(home - her) * smoothstep(2.0, 2.9, t);
    nan.tipTo = this.tipOver(this.end); nan.look = this.end.clone().setY(this.end.y - 0.1);
    stage.picture.grade.cloud = 1 - smoothstep(0.05, 0.55, t);
    if (t > 0.9 && !this.says) this.say(save.done.includes('met-nan') ? W.again : W.notAFish, 3.4);
    if (t > 1.1 && nan.mood === 'startled') nan.feel('watching');
    if (t < 3) return;
    this.act = null; this.size = 1; nan.tipTo = nan.look = null; nan.feel('fishing');
    me.place(LANDING[0], PERCH_Y, LANDING[2], home);
    eye.yaw = home; eye.pitch = 0.62; ears.step(this.g.p3(me.at), 'wood', 1);
    this.g.done('met-nan');
  }

  /** Screen to valley: where the finger or the mouse touches the small land. */
  private touch(): { x: number; z: number } | null {
    const p = this.pointer, land = (x: number, z: number) => Math.max(-20, groundHeight(x, z));
    this.ray.setFromCamera(SPOT.set((p.x / innerWidth) * 2 - 1, 1 - (p.y / innerHeight) * 2), this.g.stage.camera);
    const o = asGiant(this.g.p3(this.ray.ray.origin)), d = this.ray.ray.direction;
    if (d.y > -0.03) return null;
    let t0 = 0, t = Math.max(0, (o[1] - 130) / -d.y);
    for (let i = 0; i < 90; i++) {
      if (o[1] + d.y * t < land(o[0] + d.x * t, o[2] + d.z * t)) {
        for (let k = 0; k < 6; k++) { const m = (t0 + t) / 2; if (o[1] + d.y * m < land(o[0] + d.x * m, o[2] + d.z * m)) t = m; else t0 = m; }
        return { x: o[0] + d.x * t, z: o[2] + d.z * t };
      }
      t0 = t; t += 7;
    }
    return null;
  }

  private stepLean(a: Lean, dt: number, axis: { x: number; y: number }): void {
    const { me } = this.g, push = Math.hypot(axis.x, axis.y), x0 = a.x, z0 = a.z;
    // A mouse or a finger is the paw, and then the keys are the feet. Without one, the keys move the paw and the feet follow.
    if (a.aimed) { a.idle += dt; if (push > 0.05) { a.a = wrap(a.a + axis.x * 1.15 * dt); this.zoom = clamp(this.zoom - axis.y * 0.7 * dt, -0.6, 1); } }
    else if (push > 0.05) {
      a.idle = 0;
      // Forward is away from the belly.
      const fx = -Math.sin(a.a), fz = -Math.cos(a.a), v = 400 * dt;
      a.tx = a.x + (fx * axis.y - fz * axis.x) * v; a.tz = a.z + (fz * axis.y + fx * axis.x) * v;
    } else a.idle += dt;
    const hit = a.aimed && (this.pointer.down || !this.pointer.touch) ? this.touch() : null;
    if (hit) { a.tx = hit.x; a.tz = hit.z; }
    // As far as an arm goes, even a long one.
    const [ox, , oz] = asGiant(nestPoint(a.a, LIP.r)), dx = a.tx - ox, dz = a.tz - oz, reach = Math.hypot(dx, dz), most = REACH * SCALE;
    if (reach > most) { a.tx = ox + (dx / reach) * most; a.tz = oz + (dz / reach) * most; }
    a.tx = clamp(a.tx, -326, 326); a.tz = clamp(a.tz, -66, 640);
    const k = 1 - Math.exp(-(a.aimed ? 9 : 7) * dt); a.x += (a.tx - a.x) * k; a.z += (a.tz - a.z) * k;
    const want = a.hold ? 0 : a.aimed ? (this.pointer.down ? 1 : 0.12) : a.idle < 0.35 ? 1 : 0.2;
    a.press += (want - a.press) * (1 - Math.exp(-11 * dt));
    if (a.hold) a.puff = Math.min(1, Math.max(0, a.puff) + dt / 1.15); else if (a.puff < 0) a.puff = Math.min(0, a.puff + dt * 0.9);
    // The rest of the beaver shuffles round after its paw. Round her, not through her.
    const gone = wrap(nestAngle(...asXZ(a.x, a.z)) - a.a), far = Math.max(0, Math.abs(gone) - 0.85) * Math.sign(gone) * smoothstep(0.35, 0.8, fromNest(...asXZ(a.x, a.z)));
    if (!a.aimed) a.a = wrap(a.a + clamp(far * (1 - Math.exp(-3 * dt)), -1.3 * dt, 1.3 * dt));
    const gap = wrap(a.a - NAN_ANGLE); if (Math.abs(gap) < 0.3) a.a = NAN_ANGLE + 0.3 * (gap < 0 ? -1 : 1);
    a.lean += (standFor(a.x, a.z, a.a) - a.lean) * (1 - Math.exp(-6 * dt));
    const [px, , pz] = nestPoint(a.a, LIP.r + lerp(0.27, 0.13, a.lean)), near = 1 - Math.exp(-(a.t < 0.6 ? 9 : 30) * dt); me.at.set(lerp(me.at.x, px, near), PERCH_Y, lerp(me.at.z, pz, near)); me.yaw = a.a + Math.PI; me.mode = 'lean';
    this.paw.set(...asSmall([a.x, pawHeight(a.x, a.z, a.press), a.z]));
    // Held out open: pressed, it lies in the grass for somebody to climb on. Let go, and up it comes.
    const high = a.open ? this.held.offerHand(a.x, a.z, this.pointer.down || (!a.aimed && a.idle > 1.2 && a.idle < 9), dt) : null;
    if (high !== null) { const q = this.held.hand!.palm.at; this.paw.set(...asSmall([q.x, q.y, q.z])); this.g.sendReach({ x: q.x, z: q.z, press: 0, puff: 0, lean: a.lean, y: high }); return; }
    if (a.press > 0.4) {
      this.strokes.draw(x0, z0, a.x, a.z, PAW_WIDE, (a.press - 0.4) / 0.6);
      this.rubAt -= dt;
      if (Math.hypot(a.x - x0, a.z - z0) > 1 && this.rubAt < 0) { this.rubAt = 0.17; this.feel(a.x, a.z); }
    }
    this.g.sendReach({ x: a.x, z: a.z, press: a.press, puff: a.puff, lean: a.lean });
    if (a.leap && a.t > 0.75 && this.held.mine) this.jumpIn(a.x, a.z);
  }

  /** Every place feels different under a paw, and sounds different. */
  private feltAt = '';
  private feel(x: number, z: number): void {
    const { ears } = this.g, at = this.g.p3(this.paw), ground = groundHeight(x, z), step = STEPS.findIndex(([sx, sz, r]) => Math.hypot(x - sx, z - sz) < r + 11), town = Math.hypot(x, z) < 52, zone = zoneAt(x, z), wet = !town && wildWater(x, z, ground) !== null;
    const what = town ? 'town' : step >= 0 ? `step${step}` : wet ? 'water' : zone === 'whitetooth' && ground > 34 ? 'tooth' : zone ?? 'grass', fresh = what !== this.feltAt;
    this.feltAt = what;
    // The stone steps are a scale, the town is a drawer full of bells, and the snow squeaks.
    if (step >= 0 && !town) { if (fresh) ears.log(STEP_NOTES[step % STEP_NOTES.length]!, at, 0.85); }
    else if (town) { ears.bell(at, fresh ? 0.42 : 0.12); }
    else if (wet) { ears.splash(at, 0.22); }
    else if (what === 'tooth') { ears.log(fresh ? 86 : 90, at, 0.3); if (fresh && !this.says) this.say(W.tooth, 4.5); }
    else ears.leafShut(at);
  }

  private stepIn(a: In): void {
    const { me, eye, ears } = this.g, u = clamp(a.t / LEAP), goal = V(asSmall(a.to));
    me.at.lerpVectors(a.from, goal, smoothstep(0, 1, u)); me.at.y += 0.3 * Math.sin(Math.PI * Math.pow(u, 0.62)) * (1 - u); me.vel.set(0, u < 0.35 ? 3 : -12, 0);
    this.size = 0.4 * Math.pow(1 / (0.4 * SCALE), smoothstep(0, 1, u)); me.mode = u < 0.35 ? 'air' : 'flail';
    if (a.t < LEAP) return;
    this.act = null; this.size = 1; this.fallen = 0;
    me.dropIn(...a.to, a.yaw); this.g.moved();
    if (a.plain) { eye.yaw = a.yaw; eye.pitch = 0.9; } else this.held.jumped();
    eye.cut(); ears.voice(a.to, 'yelp');
  }

  tick(dt: number, time: number): void {
    const { me, stage, beaver, p3 } = this.g, { nan, line } = this.nest, a = this.act, riding = a?.do === 'up';
    if (this.fallen !== null) { this.fallen += dt; if (!me.inAir && !me.leaf && this.fallen > 1) this.fallen = null; }
    this.bait.visible = !riding;
    beaver.group.scale.setScalar(this.size); beaver.mine = a?.do === 'lean' && a.t > 0.35;
    if (riding || a?.do === 'pop') this.hang();
    // The thread runs from whatever has its end to the tip of a rod as long as a street.
    this.string.a.copy(riding ? this.mouthAt : this.bait.position); if (!riding) this.string.a.y += 0.27;
    this.string.b.set(...asGiant(p3(nan.tip))); this.string.tight.value = riding ? 0.05 + 0.4 * Math.exp(-a.t * 1.2) : 0; this.string.swing.value = riding ? 0.12 : 1.1;
    if (a?.do === 'pop') line.b.copy(this.mouthAt); else if (riding) line.b.copy(this.end); else line.b.set(...asSmall([THREAD.x, this.bait.position.y, THREAD.z]));
    this.held.tick(dt);
    this.paws(dt);
    this.strokes.tick(dt);
    if (this.gust) { const w = this.gust; w.t += dt; U.uGust.value.set(w.x, w.z, w.a, w.t * BREATH.speed); if (w.t > 5.6) { this.gust = null; U.uGust.value.w = -1; } }
    this.blown.visible = !!this.gust;
    if (this.here && time > this.lightsAt) { this.lightsAt = time + 2; this.lights.set(this.g.makers.places().map((p) => ({ x: p.x, y: groundHeight(p.x, p.z), z: p.z, free: p.kind === 'free' }))); }
    if (this.says && this.says.until < time) this.says = null;
    // While somebody else has the thread there is nothing to press but letting go.
    const quiet = riding || a?.do === 'pop' || a?.do === 'in' || this.held.quiet;
    if (quiet !== this.quiet) { this.quiet = quiet; this.g.ui.still(quiet); }
  }
  private quiet = false;
  /** The teeth have the thread, and the rest of the beaver hangs from them. */
  private hang(): void {
    const { beaver, p3 } = this.g, a = this.act;
    if (a?.do !== 'up' && a?.do !== 'pop') return;
    beaver.group.updateMatrixWorld(true);
    const want = a.do === 'up' ? V(asGiant(p3(this.end))) : this.end.clone(), first = a.do === 'up' ? smoothstep(0, 0.35, a.t) : 1 - smoothstep(2.35, 2.6, a.t);
    this.mouthAt.setFromMatrixPosition(beaver.mouth.matrixWorld);
    beaver.group.position.addScaledVector(want.clone().sub(this.mouthAt), first); this.mouthAt.lerp(want, first);
  }
  /** Everybody's paw that is in the valley right now, for everything that grows there. */
  private paws(dt: number): void {
    const list = this.g.others.reaching(), a = this.leaning, k = 1 - Math.exp(-10 * dt); if (a) list.unshift(a);
    const lying = this.held.pressing();
    if (lying) { list.unshift(lying); if (lying.press > 0.9) this.strokes.draw(lying.x, lying.z - 1, lying.x, lying.z, PAW_WIDE * 0.7, 0.5); }
   
    U.uPaw.value.forEach((w, i) => { const p = list[i]; if (!p) { w.w *= 1 - k; return; } w.set(p.x, p.z, PAW_WIDE, w.w + (p.press - w.w) * k); });
  }

  private say(text: string, seconds: number): void { this.says = { text, until: this.g.clock + seconds }; }
  tags(add: (id: string, at: Vector3, up: number, name: string, kind: Tag['kind'], says?: string) => void): void {
    const at = this.nest.nan.beaver.group.position;
    // From up here everybody is a speck, so everybody has a name.
    if (this.leaning) for (const o of this.g.others.all.values()) if (!o.person.place && !atNest(o.at.x, o.at.y, o.at.z)) add('small-' + o.person.id, V(asSmall([o.at.x, o.at.y + 14, o.at.z])), 0, o.person.name, 'person');
    // And whatever people have made says whose it is, when your paw comes near.
    const l = this.leaning; if (l && !l.open) for (const p of this.g.makers.places().map((q) => ({ q, d: Math.hypot(q.x - l.x, q.z - l.z) })).filter((e) => e.d < 34).sort((a, b) => a.d - b.d).slice(0, 1)) add('small-made', V(asSmall([p.q.x, groundHeight(p.q.x, p.q.z) + 22, p.q.z])), 0, p.q.kind === 'free' ? p.q.name : `${p.q.name}. ${p.q.what}`, 'person');
    if (this.says) add('nan', at, 0.92, W.nan, 'town', this.says.text);
    else if (this.here && !this.act && this.g.me.at.distanceTo(at) < 1.6) add('nan', at, 0.9, W.nan, 'town');
  }
  mode(m: Mode): Mode { return this.held.waving ? 'wave' : m; }
  /** Extra words for the body: where the paw is and how much air is in the cheeks. */
  get pose(): { paw: Vector3 | null; breath: number; charge?: number; mode?: Mode } { const a = this.leaning; if (a?.open && this.held.hand?.palm.group.parent) return { mode: 'offer' as Mode, paw: this.held.hand.wristSmall, breath: 0, charge: a.lean }; return a ? { paw: this.paw, breath: a.puff, charge: a.lean } : { paw: null, breath: 0 }; }

  // ---- the camera

  /** The wheel comes closer while leaning in. Turning would only lose the place. */
  turn(zoom: number): boolean { if (!this.leaning) return false; this.zoom = clamp(this.zoom + zoom * 0.3, -0.6, 1); return true; }

  shot(dt: number, sinceLook: number): Shot | null {
    const { me, eye, stage, p3 } = this.g, { nan } = this.nest, a = this.act, tall = stage.camera.aspect < 0.8;
    if (a?.do === 'up') {
      const swing = REEL.tug + REEL.up, m = this.mouthAt, way = V(asGiant(p3(nan.before(0)))).sub(m).normalize();
      if (a.t < 1.15) return { at: new Vector3(m.x + 2.1, Math.max(1.25, m.y + 0.15), m.z + (tall ? 3.6 : 2.7)), to: new Vector3(m.x, m.y - 0.1 + 0.5 * a.t, m.z), hold: 6, wide: 2 };
      if (a.t < swing + 0.25) {
        // Looking down past its own belly: the feet, the pond, the town, the tree, the whole valley.
        const spin = 0.7 + a.t * 0.16, far = lerp(1.35, 1.9, smoothstep(1, 5, a.t)) * (tall ? 1.25 : 1);
        return { at: new Vector3(m.x + Math.sin(spin) * far * 0.8, m.y + far * 0.95, m.z + Math.cos(spin) * far * 0.8), to: new Vector3(m.x - Math.sin(spin) * 0.5, m.y - 2.6, m.z - Math.cos(spin) * 0.5), hold: 4.5, wide: 16 };
      }
      const near = smoothstep(swing + REEL.swing, REEL_TIME, a.t);
      return { at: m.clone().addScaledVector(way, -lerp(5.2, 4, near)).add(new Vector3(0.35, -0.75, 0)), to: m.clone().addScaledVector(way, 30).add(new Vector3(0, -3.4, 0)), hold: a.t < swing + 0.4 ? 60 : 5, wide: tall ? 14 : 8 };
    }
    if (a?.do === 'pop') {
      // From across the valley: her, whoever she has caught, and what they are standing over.
      const m = V(LANDING).lerp(V(NAN_AT), 0.5), c = V(NEST).sub(m).setY(0).normalize(), k = smoothstep(1.4, 2.9, a.t);
      return { at: m.clone().addScaledVector(c, lerp(1.55, 1.9, k) * (tall ? 1.35 : 1)).add(new Vector3(0.25, lerp(0.95, 1.25, k), 0)), to: m.clone().add(new Vector3(0, lerp(0.72, 0.5, k), 0)), hold: a.t < 0.05 ? 60 : 4, wide: tall ? 6 : 2 };
    }
    if (a?.do === 'lean') {
      const z = this.zoom, at = V(nestPoint(a.a, LIP.r - 0.06 + 0.35 * z + (tall ? 0.55 : 0), 0.98 + 0.6 * z + (tall ? 0.62 : 0)));
      // Somebody the size of a crumb is in your paw. Bend down to them.
      if (a.open) {
        // The picture rests, and only comes along when the paw gets to its edge. Otherwise mouse and paw would chase each other.
        const c = this.calm ??= this.paw.clone(), dx = this.paw.x - c.x, dz = this.paw.z - c.z, d = Math.hypot(dx, dz), free = 0.17;
        if (d > free) { const k = (1 - free / d) * (1 - Math.exp(-1.6 * dt)); c.x += dx * k; c.z += dz * k; }
        const back = V(nestPoint(a.a, LIP.r)).sub(c).setY(0).normalize();
        return { at: c.clone().addScaledVector(back, tall ? 0.4 : 0.33).setY(NEST[1] + (tall ? 0.6 : 0.46)), to: c.clone().setY(NEST[1] + 0.06), hold: 3 };
      }
      this.calm = null;
      return { at, to: V(NEST).lerp(this.paw, 0.24).setY(NEST[1] - 0.02), hold: 3, wide: 4 + (a.puff > 0 ? -5 * a.puff : 7 * -a.puff) };
    }
    if (a?.do === 'in') {
      // From where you were leaning, down after yourself, and in the end exactly where the valley's own picture begins.
      const cam = a.cam ??= stage.camera.position.clone(), seen = a.seen ??= stage.camera.position.clone().add(stage.camera.getWorldDirection(new Vector3()).multiplyScalar(0.9)), k = smoothstep(0.12, 1, a.t / LEAP), [gx, , gz] = asGiant(nestPoint(a.yaw - Math.PI, LIP.r)), l = Math.hypot(a.to[0] - gx, a.to[2] - gz) || 1;
      const end = V(asSmall([a.to[0] + ((a.to[0] - gx) / l) * 35, a.to[1] + 88, a.to[2] + ((a.to[2] - gz) / l) * 35])), low = V(asSmall([a.to[0], a.to[1] - 60, a.to[2]]));
      return { at: cam.clone().lerp(end, k), to: seen.clone().lerp(low, smoothstep(0, 0.75, k)), hold: 60, wide: 12 * k };
    }
    const held = this.held.shot(dt, tall, sinceLook);
    if (held) return held;
    if (this.fallen !== null && me.inAir && !me.leaf && me.state === 'free' && me.above > 9) { const s = Math.sin(eye.yaw), c = Math.cos(eye.yaw); return { at: me.at.clone().add(new Vector3(-s * 2.6, 3.4, -c * 2.6)), to: me.at.clone().add(new Vector3(s * 1.2, -3.4, c * 1.2)), hold: 14, wide: 14, own: true }; }
    if (!this.here) return null;
    // Standing here, the valley is what you came to see. Turn round, and it is the horizon.
    const inward = nestAngle(me.at.x, me.at.z) + Math.PI;
    if (sinceLook > 3 && Math.cos(wrap(eye.yaw - inward)) > -0.2) eye.settle(inward, dt, 1.4, 0.74);
    const facing = clamp(0.5 + 0.7 * Math.cos(wrap(eye.yaw - inward))), reach = lerp(2.5, tall ? 2.05 : 1.42, facing) * (eye.reach / 4.7), head = me.at.clone().setY(me.at.y + 0.98), side = new Vector3(-Math.cos(eye.yaw), 0, Math.sin(eye.yaw)).multiplyScalar(facing * (tall ? 0.1 : 0.46)), dir = new Vector3(-Math.sin(eye.yaw) * Math.cos(eye.pitch), Math.sin(eye.pitch), -Math.cos(eye.yaw) * Math.cos(eye.pitch));
    const to = head.clone().lerp(V(NEST), 0.74 * facing).addScaledVector(side, 0.45), at = head.addScaledVector(dir, reach).add(side);
    at.y = Math.max(at.y, PERCH_Y + 0.3);
    return { at, to, hold: 7, wide: 6 * facing, own: true };
  }
}
