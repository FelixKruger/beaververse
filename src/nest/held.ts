// You at the nest and you in the valley, both at once. The big one holds out a paw, the small one is in it, and whatever one does the other does too.
import { Vector3 } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import type { Game } from '../game/game.ts';
import type { Shot } from '../play/eye.ts';
import type { Lamp } from '../engine/stage.ts';
import { carved } from '../engine/ready.ts';
import { clamp, lerp, smoothstep } from '../engine/noise.ts';
import { tier } from '../engine/quality.ts';
import { inTurn } from '../engine/slices.ts';
import { Beaver } from '../play/beaver.ts';
import { wear } from '../play/hats.ts';
import { asGiant, asSmall, fromNest, LIP, NAN, nestAngle, nestPoint, PERCH_Y, standFor } from '../../shared/nest.ts';
import { paceIn, palmFloor } from '../../shared/palm.ts';
import { groundHeight } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import { GRAVITY } from '../../shared/pond.ts';
import { Palm } from './palm.ts';
import { sculptPalm } from './palm-shape.ts';
import { Theirs } from './theirs.ts';
import { NEST_WORDS as W } from './words.ts';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const V = (p: { x: number; y: number; z: number }): Vector3 => new Vector3(p.x, p.y, p.z);

/** Somebody at the nest with a paw held out, as everybody in the valley sees them: the arm of a giant, and at the end of it a real place. */
export class Offered {
  readonly big: Beaver;
  readonly palm: Palm;
  /** Which side of the nest it stands on, and how far it leans over, 0 to 1. */
  side = Math.PI - 0.2; lean = 0.6;
  /** What it looks at, in the valley's own metres. */
  readonly sees = new Vector3();
  /** What it copies from the small one. */
  does = { wave: 0, gasp: 0 };
  private readonly wrist = new Vector3();
  private readonly look = new Vector3();
  private readonly arm = new Vector3();

  constructor(palm: Palm, big: Beaver) { this.palm = palm; this.big = big; big.handless = true; }

  update(dt: number): void {
    const { palm, big } = this, feet = nestPoint(this.side, LIP.r + lerp(0.27, 0.13, this.lean)), [px, , pz] = asSmall([palm.at.x, 0, palm.at.z]), inward = this.side + Math.PI;
    const towards = Math.atan2(px - feet[0], pz - feet[2]);
    big.group.position.set(feet[0], PERCH_Y, feet[2]); big.group.rotation.y = inward + clamp(wrap(towards - inward), -0.5, 0.5);
    big.group.updateMatrixWorld(true);
    this.arm.setFromMatrixPosition(big.jointAt('foreR'));
    palm.elbow.set(...asGiant([this.arm.x, this.arm.y, this.arm.z]));
    palm.update(dt);
    const w = palm.wristAt(this.wrist);
    this.wrist.set(...asSmall([w.x, w.y, w.z]));
    this.look.set(...asSmall([this.sees.x, this.sees.y, this.sees.z]));
    big.update(dt, { mode: 'offer' as never, speed: 0, vy: 0, charge: this.lean, lean: 0, turn: 0, wet: 0, paw: this.wrist, look: this.look, does: this.does });
  }
  /** Its owner stands at the nest and moves by themselves: only the paw and the end of the arm follow. */
  follow(dt: number): void {
    const { palm, big } = this;
    big.group.updateMatrixWorld(true); this.arm.setFromMatrixPosition(big.jointAt('foreR'));
    palm.elbow.set(...asGiant([this.arm.x, this.arm.y, this.arm.z])); palm.update(dt);
    const w = palm.wristAt(this.wrist); this.wrist.set(...asSmall([w.x, w.y, w.z]));
  }
  get wristSmall(): Vector3 { return this.wrist; }
  /** Where its nose is, in the valley's own metres. */
  face(out = new Vector3()): Vector3 { out.setFromMatrixPosition(this.big.jointAt('snout')); return out.set(...asGiant([out.x, out.y, out.z])); }
}

export type HeldState = 'off' | 'out' | 'in' | 'thrown' | 'down' | 'missed' | 'going';
/** How high, in metres, for the first throw and for each one that is pressed in time. */
export const THROWS = [18, 32, 52, 78, 112] as const;
const OVER = 46, HIGH = 100;

export class Held {
  private readonly g: Game;
  mine: Offered | null = null;
  state: HeldState = 'off';
  /** Seconds in this state, seconds since falling out of the nest, and since the last landing in the palm. */
  t = 0; since = 0; landed = 99;
  level = 0;
  /** Landings in this visit, for whoever wants to know whether anybody does it twice. */
  catches = 0;
  private making: Promise<Offered> | null = null;
  private readonly v = new Vector3();
  private dip = 0; private dv = 0;
  private wind = -1;
  private early = false;
  private base = 0;
  private lastVy = 0;
  private wave = 0;
  /** A little light of its own, or nobody would find you in there at dusk. */
  private readonly lamp: Lamp = { x: 0, y: -999, z: 0, radius: 15, color: [1, 0.66, 0.34], phase: 0 };
  private readonly was = new Vector3();
  private readonly nose = new Vector3();
  private readonly toward = new Vector3(0, 0, -1);
  readonly theirs: Theirs;
  /** My own paw, held out from the nest to somebody else. */
  hand: Offered | null = null;
  private flying = false;
  private host = '';
  constructor(game: Game) {
    this.g = game; this.theirs = new Theirs(game, (look, big) => this.build(look, big));
    game.others.wrist = (id) => this.theirs.arm(id)?.wristSmall ?? null;
  }
  private shape: Promise<BufferGeometry> | null = null;
  private async build(look: { fur: number; scarf: string }, body: Beaver | null): Promise<Offered> {
    const { g } = this, fine = tier === 'high', shape = await (this.shape ??= carved({ name: 'palm', args: [fine ? 1 : 0] }).then((s) => s ?? sculptPalm(fine))), palm = new Palm(shape), big = body ?? await inTurn(() => new Beaver(look));
    palm.dress(look);
    await g.stage.prepare(palm.group); if (!body) await g.stage.prepare(big.group);
    return new Offered(palm, big);
  }

  // ---- holding it out to somebody else

  /** From the nest: my paw turns over and somebody may climb on. False if it is not ready yet. */
  async reachOut(): Promise<void> { const { g } = this; this.hand ??= await this.build({ fur: g.save.coat.fur, scarf: g.save.coat.scarf }, g.beaver); }
  offerHand(x: number, z: number, low: boolean, dt: number): number | null {
    const o = this.hand;
    if (!o) return null;
    const at = o.palm.at, land = Math.max(groundHeight(x, z), -13);
    if (!o.palm.group.parent) { Object.assign(at, { x, z, y: land + OVER }); o.palm.roll = Math.PI; o.palm.curl = -0.2; this.g.town.group.add(o.palm.group); }
    o.big.handless = true;
    // Somebody small is in it, or may want to be: never faster than they can enjoy.
    const dx = x - at.x, dz = z - at.z, d = Math.hypot(dx, dz), step = Math.min(d, Math.min(26, d * 2.2) * dt); if (d > 0.01) { at.x += (dx / d) * step; at.z += (dz / d) * step; }
    let floor = -13; for (const [u, w] of [[0, 0], [11, 0], [-11, 0], [0, 11], [0, -11]] as const) floor = Math.max(floor, groundHeight(at.x + u, at.z + w));
    at.y += (floor + (low ? 0.4 : OVER) - at.y) * (1 - Math.exp(-1.5 * dt));
    at.yaw += wrap(Math.atan2(at.x - o.palm.elbow.x, at.z - o.palm.elbow.z) - at.yaw) * (1 - Math.exp(-4 * dt));
    o.palm.roll *= Math.exp(-8 * dt); o.palm.curl += ((low ? -0.3 : 0.25) - o.palm.curl) * (1 - Math.exp(-4 * dt));
    o.follow(dt);
    return at.y;
  }
  takeBack(): void { const o = this.hand; if (!o?.palm.group.parent) return; o.palm.group.removeFromParent(); o.big.handless = false; }

  get active(): boolean { return this.state !== 'off'; }
  /** Nothing on the screen but the picture: from the jump until a breath after the first landing. */
  get quiet(): boolean { return this.state === 'out' || (this.catches === 1 && this.state === 'in' && this.landed < 1.1); }
  get waving(): boolean { return this.wave > 0; }

  /** The other me, made while nobody waits for it. */
  make(): Promise<Offered> {
    return this.making ??= (async () => { const { coat } = this.g.save, o = await this.build({ fur: coat.fur, scarf: coat.scarf }, null); wear(o.big, coat.hat); return this.mine = o; })();
  }
  /** Giants of this moment that are not somebody standing at the nest on their own feet. */
  giants(): Object3D[] { return [...(this.mine?.big.group.parent ? [this.mine.big.group] : []), ...this.theirs.giants()]; }

  // ---- holding it out

  /** The paw that was in the valley turns over and stays there. Returns where to jump, or null if the big one is not ready yet. */
  offer(x: number, z: number, side: number, lean: number): P3 | null {
    const o = this.mine, { g } = this;
    if (!o) return null;
    // Over the meadows, and no further than an arm is long.
    const [ox, , oz] = asGiant(nestPoint(side, LIP.r)), dx = clamp(x, -230, 230) - ox, dz = clamp(z, 118, 560) - oz, k = Math.min(1, 440 / Math.hypot(dx, dz)), aside = 74 / Math.hypot(dx, dz), px = clamp(ox + dx * k - dz * aside, -250, 250), pz = Math.max(118, oz + dz * k + dx * aside);
    this.base = Math.max(groundHeight(px, pz), 0) + 62;
    Object.assign(o.palm.at, { x: px, y: this.base, z: pz, yaw: Math.atan2(px - ox, pz - oz) });
    o.side = side; o.lean = Math.max(0.45, lean); o.palm.curl = -0.25; o.palm.roll = Math.PI; o.big.mine = true;
    this.v.set(0, 0, 0); this.dip = this.dv = 0; this.wind = -1; this.early = false; this.level = 0; this.catches = 0; this.landed = 99; this.since = 0;
    if (!o.big.group.parent) g.town.group.add(o.big.group, o.palm.group);
    if (!g.stage.lamps.includes(this.lamp)) g.stage.lamps.push(this.lamp);
    this.go('out');
    return [px, this.base + HIGH, pz];
  }
  private go(s: HeldState): void { this.state = s; this.t = 0; }
  private gone(): void { const o = this.mine; this.state = 'off'; const { lamps } = this.g.stage, i = lamps.indexOf(this.lamp); if (i >= 0) lamps.splice(i, 1); this.clouds(true); o?.big.group.removeFromParent(); o?.palm.group.removeFromParent(); this.g.sendPalm(null); }
  /** The clouds make way while you fall. */
  private clouds(on: boolean): void { const c = this.g.town.wilds?.group.getObjectByName('clouds'); if (c) c.visible = on; }
  /** Which way my own face is from here. */
  private aim(): void { const o = this.mine!; o.face(this.nose); this.toward.copy(this.nose).sub(V(o.palm.at)).setY(0).normalize(); }

  private get floor(): number | null { const { at } = this.g.me; return this.mine ? palmFloor(this.mine.palm.at, at.x, at.z) : null; }
  /** Feet on the palm. */
  get on(): boolean { const f = this.floor, { me } = this.g; return f !== null && !me.inAir && !me.leaf && Math.abs(me.at.y - f) < 1.6; }

  // ---- the buttons

  jump(): boolean {
    const { me } = this.g;
    if (!this.active) return this.jumpAsGuest();
    if (this.state === 'going' || this.state === 'missed' || me.leaf) return false;
    if (this.on) {
      if (this.wind < 0) { this.level = this.landed < 0.2 && this.catches > 1 ? Math.min(THROWS.length - 1, this.level + 1) : 0; this.wind = 0; }
      return true;
    }
    if (this.state === 'out') return true;
    // Just before landing it is the next throw. High up it is the leaf. In between nothing happens, and nothing is lost.
    const f = this.floor, h = me.at.y - (f ?? -99), v = -me.vel.y, touch = v > 0 && f !== null ? (-v + Math.sqrt(v * v + 2 * GRAVITY * Math.max(0, h))) / GRAVITY : 9;
    if (touch < 0.45) { this.early = true; return true; }
    return h < 24 || Math.abs(v) > 17;
  }
  /** In somebody else's paw it is still me who decides when to fly. */
  private jumpAsGuest(): boolean {
    const { me } = this.g, u = this.theirs.under();
    if (!u || me.leaf) return false;
    const h = me.at.y - (palmFloor(u.o.palm.at, me.at.x, me.at.z) ?? 0), v = -me.vel.y;
    if (!me.inAir) { this.level = this.landed < 0.2 && this.flying ? Math.min(THROWS.length - 1, this.level + 1) : 0; this.throwGuest(u); return true; }
    if (v > 0 && (-v + Math.sqrt(v * v + 2 * GRAVITY * Math.max(0, h))) / GRAVITY < 0.45) { this.early = true; return true; }
    return h < 24 || Math.abs(v) > 17;
  }
  private throwGuest(u: { v: { x: number; z: number } }): void { const { me, ears } = this.g; this.early = false; this.flying = true; me.thrown(THROWS[this.level]!); me.vel.x = u.v.x; me.vel.z = u.v.z; ears.cloud(this.g.p3(me.at)); ears.leafOpen(this.g.p3(me.at)); this.g.note('thrown'); }
  /** Standing in, or flying over, a paw that is not mine. */
  private guest(dt: number): void {
    const { me, ears, beaver, eye } = this.g, u = this.theirs.under(), vy = me.vel.y;
    this.landed += dt;
    // Do nothing and you come down in the paw you left. Steer, and you go where you like.
    const home = this.flying && me.inAir && !me.leaf ? this.theirs.where(this.host) : null;
    if (home && Math.hypot(home.x - me.at.x, home.z - me.at.z) < 60) { const k = 1 - Math.exp(-1.7 * dt), to = (d: number) => clamp(d * 0.9, -11, 11); me.vel.x += (to(home.x - me.at.x) - me.vel.x) * k; me.vel.z += (to(home.z - me.at.z) - me.vel.z) * k; }
    if (!u) { if (!me.inAir || me.leaf) this.flying = false; this.lastVy = vy; if (home) { eye.carry(this.was.subVectors(me.at, this.was)); this.was.copy(me.at); } return; }
    this.host = u.id;
    u.o.face(this.nose); this.toward.copy(this.nose).sub(V(u.o.palm.at)).setY(0).normalize();
    if (!me.inAir && this.lastVy < -5) {
      this.landed = 0; me.soft(); ears.hill(this.g.p3(me.at), 'foot'); ears.leafShut(this.g.p3(me.at));
      if (this.early) { this.level = Math.min(THROWS.length - 1, this.level + 1); this.throwGuest(u); } else if (!this.flying) this.level = 0;
    } else if (this.flying && this.lastVy > 0 && vy <= 0) { beaver.blinkNow(); u.o.big.blinkNow(); ears.chord(0.16 + 0.05 * this.level); }
    this.lastVy = vy; eye.carry(this.was.subVectors(me.at, this.was)); this.was.copy(me.at);
  }
  /** The other button: down to the grass, and up again. */
  press(): boolean {
    if (!this.on || this.wind >= 0) return false;
    if (this.state === 'in') { this.go('down'); if (!this.g.save.done.includes('set-down')) { this.g.done('set-down'); this.g.ui.line(W.walkOff, 9); } return true; }
    if (this.state === 'down') { this.go('in'); return true; }
    return false;
  }
  get label(): 'down' | 'up' | null { return this.on && !this.quiet ? (this.state === 'in' ? 'down' : this.state === 'down' ? 'up' : null) : null; }
  get throws(): boolean { if (this.active) return this.on && !this.quiet; return !this.g.me.inAir && !!this.theirs.under(); }

  // ---- every frame

  /** Before the feet move: the paw goes where it goes, and takes whoever stands in it along. */
  before(dt: number, axis: { x: number; y: number }): void {
    const o = this.mine, { me, eye } = this.g;
    for (const [id, q] of this.g.others.all) if (q.reach?.y !== undefined) this.theirs.at(id, { x: q.reach.x, y: q.reach.y, z: q.reach.z, yaw: 0 }, true); else if (this.theirs.arm(id)) this.theirs.drop(id);
    this.theirs.before(dt);
    this.g.town.walk.paws = [...(o && this.active ? [o.palm.at] : []), ...this.theirs.paws()];
    if (!o || this.state === 'off') return;
    const p = o.palm.at, on = this.on, x0 = p.x, y0 = p.y, z0 = p.z, push = Math.min(1, Math.hypot(axis.x, axis.y)), ease = (rate: number) => 1 - Math.exp(-rate * dt);
    this.t += dt; this.landed += dt; this.wave = Math.max(0, this.wave - dt); if (this.since > 0) this.since += dt;
    let tx = 0, tz = 0, fast = 1.6;
    if (this.state === 'in' && on && push > 0.05 && this.wind < 0) {
      // Walk, and it goes that way. It is your own paw, after all.
      const way = eye.heading + Math.atan2(-axis.x, axis.y), off = (me.at.x - p.x) * Math.sin(way) + (me.at.z - p.z) * Math.cos(way), pace = paceIn(off) * push;
      tx = Math.sin(way) * pace; tz = Math.cos(way) * pace; fast = 1.3;
    } else if (this.state === 'thrown' && !me.leaf) {
      const dx = me.at.x - p.x, dz = me.at.z - p.z, d = Math.hypot(dx, dz), pace = Math.min(9.5, d * 2.4);
      if (d > 0.1) { tx = (dx / d) * pace; tz = (dz / d) * pace; } fast = 6;
    } else if (this.state === 'missed') {
      const dx = me.at.x + this.toward.x * 19 - p.x, dz = me.at.z + this.toward.z * 19 - p.z, d = Math.hypot(dx, dz);
      if (d > 0.5) { const pace = Math.min(34, d * 1.1); tx = (dx / d) * pace; tz = (dz / d) * pace; } fast = 2.2;
    }
    this.v.x += (tx - this.v.x) * ease(fast); this.v.z += (tz - this.v.z) * ease(fast);
    p.x = clamp(p.x + this.v.x * dt, -290, 290); p.z = clamp(p.z + this.v.z * dt, 104, 600);
    // How high: over the trees, or lying in the grass with its edge at your feet.
    let low = -13; for (const [u, w] of [[0, 0], [11, 0], [-11, 0], [0, 11], [0, -11], [8, 8], [-8, -8]] as const) low = Math.max(low, groundHeight(p.x + u, p.z + w));
    const flying = this.state === 'in' || this.state === 'thrown', first = flying && this.catches < 2 && this.since < 9;
    const y = this.state === 'down' || this.state === 'missed' ? low + 0.4 : this.state === 'going' ? this.base + 60 : Math.max(low, 0) + OVER;
    if (this.state !== 'out' && !first && !(this.state === 'going' && this.t < 0.9)) this.base += (y - this.base) * ease(this.state === 'going' ? 0.7 : flying ? 0.9 : 1.7);
    // It gives when somebody lands in it, and comes back.
    this.dv += (-this.dip * 30 - this.dv * 6.6) * dt; this.dip += this.dv * dt;
    if (this.wind >= 0) { this.wind += dt; this.dip += (-5.5 - this.dip) * ease(16); this.dv = 0; }
    p.y = this.base + this.dip;
    if (this.state === 'going') { const back = 60 * clamp((this.t - 1.2) / 3) * dt; p.x += this.toward.x * back; p.z += this.toward.z * back; if (this.t > 4.4) { this.gone(); return; } }
    if (on || (this.state === 'in' && me.inAir && !me.leaf)) { me.at.x += p.x - x0; me.at.z += p.z - z0; if (on) me.at.y += p.y - y0; }
    if (on && this.state === 'in') {
      // The edge is soft: you can run against it, and the paw flies, but you do not run off.
      const dx = me.at.x - p.x, dz = me.at.z - p.z, d = Math.hypot(dx, dz), most = 9.6;
      if (d > most) { me.at.x = p.x + (dx / d) * most; me.at.z = p.z + (dz / d) * most; }
    }
    if (this.wind > 0.13) this.launch();
    const speed = Math.hypot(this.v.x, this.v.z), goodbye = 0.1 + 0.5 * Math.max(0, Math.sin(this.t * 7)) * (this.t < 2 ? 1 : 0);
    const curl = this.state === 'going' ? goodbye : this.landed < 1.4 ? 0.75 : this.state === 'down' ? -0.35 : this.state === 'thrown' ? -0.15 : 0.22 + speed * 0.012;
    o.palm.curl += (curl - o.palm.curl) * ease(6);
    o.palm.roll += ((this.state === 'out' && this.t < 0.12 ? Math.PI : 0) - o.palm.roll) * ease(8);
    p.yaw += wrap(Math.atan2(p.x - o.palm.elbow.x, p.z - o.palm.elbow.z) - p.yaw) * ease(this.state === 'out' ? 6 : 1.5);
    // The rest of the big one shuffles round the nest after its own paw, past nobody.
    const [nx, , nz] = asSmall([p.x, 0, p.z]), far = fromNest(nx, nz);
    if (far > 0.25) o.side = wrap(o.side + clamp(wrap(nestAngle(nx, nz) - o.side), -1, 1) * 0.32 * smoothstep(0.25, 0.7, far) * dt);
    const gap = wrap(o.side - NAN.a); if (Math.abs(gap) < 0.42) o.side = NAN.a + 0.42 * (gap < 0 ? -1 : 1);
    o.lean += (clamp(standFor(p.x, p.z, o.side) + 0.2, 0.45, 1) - o.lean) * ease(2);
  }
  private launch(): void {
    const { me, ears } = this.g, at = this.g.p3(me.at);
    this.wind = -1; this.early = false; this.dv = 46;
    me.thrown(THROWS[this.level]!); me.vel.x = this.v.x; me.vel.z = this.v.z; this.go('thrown');
    ears.cloud(at); ears.leafOpen(at); if (this.level > 1) ears.voice(at, 'yelp');
    this.g.note('thrown');
  }

  /** After the feet have moved. */
  tick(dt: number): void {
    const o = this.mine, { me, ears, beaver, eye } = this.g;
    this.theirs.tick(dt);
    if (!o || this.state === 'off') { this.guest(dt); return; }
    const p = o.palm.at, on = this.on, vy = me.vel.y, apart = Math.hypot(me.at.x - p.x, me.at.z - p.z);
    if ((this.state === 'out' || this.state === 'thrown') && on) {
      const hit = Math.min(48, -this.lastVy), first = this.catches === 0;
      this.catches++; this.landed = 0; this.dv -= hit * 0.62; me.soft(); this.v.multiplyScalar(0.4); this.go('in');
      ears.hill([p.x, p.y, p.z], 'foot'); ears.leafShut(this.g.p3(me.at));
      if (first) { this.g.done('caught'); this.aim(); eye.yaw = Math.atan2(this.toward.x, this.toward.z); eye.pitch = -0.02; }
      if (this.early) { this.early = false; this.level = Math.min(THROWS.length - 1, this.level + 1); this.wind = 0; }
    } else if (this.state === 'thrown') {
      // For one moment at the very top they are plainly the same creature.
      if (this.lastVy > 0 && vy <= 0) { beaver.blinkNow(); o.big.blinkNow(); ears.chord(0.16 + 0.05 * this.level); }
      if (me.leaf) { if (apart > 26) this.go('going'); }
      else if (!me.inAir && this.t > 0.4) { this.level = 0; this.go('missed'); }
    } else if (this.state === 'down' && !on && apart > 21) { this.aim(); this.go('going'); this.wave = 2.6; }
    else if (this.state === 'missed') { if (on) this.go('down'); else if (this.t > 16 || apart > 60) this.go('going'); }
    else if (this.state === 'in' && !on) { if (me.leaf) this.go('going'); else if (!me.inAir) this.go('missed'); }
    this.lastVy = vy;
    if (this.state === 'in' && this.catches === 1) {
      const passed = (s: number) => this.landed > s && this.landed - dt <= s;
      if (passed(1.2)) this.wave = 1.9;
      if (passed(2.3) && !this.g.save.done.includes('knows-itself')) { this.g.done('knows-itself'); this.g.ui.line(W.thatIsYou, 7); }
    }
    this.lamp.x = me.at.x + this.toward.x * 2.2; this.lamp.y = me.at.y + 3.4; this.lamp.z = me.at.z + this.toward.z * 2.2;
    this.clouds(this.since > 3.2);
    // Whatever one does the other does.
    o.sees.copy(me.at).setY(me.at.y + 0.9);
    o.does = { wave: this.waving || this.g.poseNow === 'wave' ? 1 : 0, gasp: this.state === 'thrown' || this.state === 'out' ? clamp(Math.abs(vy) / 26) : 0 };
    o.update(dt); o.face(this.nose);
    if (this.since > 0) this.g.sendPalm(p);
    const { sizes } = this.g.town.nest!; sizes.veil += ((this.state === 'going' ? 0.62 : 0.26) - sizes.veil) * (1 - Math.exp(-1.6 * dt));
    if (this.since > 0) { eye.carry(this.was.subVectors(me.at, this.was)); this.was.copy(me.at); }
  }
  /** Out of the nest and into the valley, all at once: the picture is cut, and it is the same picture. */
  jumped(): void { this.was.copy(this.g.me.at); this.since = 0.001; this.mine!.big.mine = false; this.aim(); }
  /** Grass and leaves under a paw that comes close. */
  pressing(): { x: number; z: number; press: number } | null {
    const o = this.mine;
    if (!o || this.state === 'off') return null;
    const { x, y, z } = o.palm.at, h = y - groundHeight(x, z);
    return h > 26 ? null : { x, z, press: smoothstep(26, 4, h) };
  }

  // ---- the camera

  shot(dt: number, tall: boolean, sinceLook: number): Shot | null {
    const { me, eye } = this.g, guest = this.active ? null : this.theirs.under(), o = guest?.o ?? this.mine;
    if (!o || (!guest && (this.state === 'off' || this.since <= 0))) return null;
    // On the grass again. Look round: it is still there, and it is waving.
    if (this.state === 'going') { if (sinceLook > 0.6 && !me.leaf) eye.settle(Math.atan2(this.toward.x, this.toward.z), dt, 2.6, -0.2); return null; }
    const m = me.at, to = this.toward, t = this.since, k = tall ? 1.3 : 1;
    const at = (back: number, high: number, side = 0) => new Vector3(m.x - to.x * back - to.z * side, m.y + high, m.z - to.z * back + to.x * side), look = (on: number, high: number) => new Vector3(m.x + to.x * on, m.y + high, m.z + to.z * on);
    if (this.state === 'out') {
      // Out of the nest without a cut: the same picture, now from inside it. Then past your own feet, and there is somebody.
      const rush = smoothstep(0, 0.75, t), over = smoothstep(1.35, 2.3, t);
      const near = at(8.5 * k, lerp(-2.2, 8.5, over), 1.5), goal = look(lerp(30, 3, over), lerp(9, -22, over));
      return { at: at(35, 88).lerp(near, rush), to: look(0, -60).lerp(goal, rush), hold: t < 0.1 ? 60 : 11, wide: 12 };
    }
    if ((guest ? me.inAir && this.flying : this.state === 'thrown') && !me.leaf) {
      const down = smoothstep(15, -20, me.vel.y);
      return { at: at(lerp(12, 8.5, down) * k, lerp(-3.4, 8, down), lerp(3, 0.5, down)), to: look(lerp(16, 2.5, down), lerp(5, -15, down)), hold: 5, wide: 8 };
    }
    if (me.leaf || !(guest || this.on || this.state === 'in')) return null;
    // First the one picture: you, the edge of your paw, and your face.
    if (!guest && this.catches === 1 && this.landed < 3.4 && sinceLook > this.landed) return tall ? { at: at(13, 4.6, 3.4), to: look(30, 11), hold: 4.2, wide: 6 } : { at: at(11.5, 2.1, -4.5), to: look(30, 9.5), hold: 4.2 };
    const back = 9.5 * k * (eye.reach / 4.7), dir = new Vector3(-Math.sin(eye.yaw) * Math.cos(eye.pitch), Math.sin(eye.pitch), -Math.cos(eye.yaw) * Math.cos(eye.pitch)), head = new Vector3(m.x, m.y + 1.5, m.z), place = head.clone().addScaledVector(dir, back);
    place.y = Math.max(place.y, (palmFloor(o.palm.at, place.x, place.z) ?? -99) + 1.1);
    head.y += 1.4 + 1.6 * Math.max(0, 0.3 - eye.pitch);
    return { at: place, to: head, hold: 8, wide: 4, own: true };
  }
}
