// The body: how a small, heavy, wet animal moves. No drawing and no network here.
import { bounceSpeed, springAt } from '../../shared/flop.ts';
import { Vector3 } from 'three';
import type { Walk } from '../engine/walk.ts';
import type { Mode } from '../../shared/protocol.ts';
import { GRAVITY, launchSpeed, POND, stumpAt } from '../../shared/pond.ts';
import type { Stump } from '../../shared/pond.ts';
import { clamp, lerp, smoothstep } from '../../shared/noise.ts';
import { limitOn, tooSteep } from '../../shared/valley.ts';
import type { Outside } from '../../shared/valley.ts';
import type { Slope, Stuff } from '../../shared/slope.ts';
import { SHOVE, SKIM, SLIDE_END, slideStep } from '../../shared/slide.ts';
import { NEST, throwAt, throwSpeed, WIND_UP } from '../../shared/slings.ts';
import type { Throw } from '../../shared/slings.ts';
import { driftAt, driftHome, inClouds } from '../../shared/rescue.ts';
import type { Drift } from '../../shared/rescue.ts';
import { roadAt } from '../../shared/wilds.ts';
import { breeze, hillFloor, ride, type Hill } from '../../shared/hill.ts';
import { BOOM, RIDE_AIR, RIDE_LENGTH, RIDE_LIP, RIDE_SPLASH, rideAt } from '../../shared/plan.ts';

/** What the body needs to know about where it is. */
export interface Ground {
  walk: Walk & { hillNow?: Hill };
  /** Height of the water surface here, or null on dry land. */
  water(x: number, z: number): number | null;
  /** Can a beaver be here at all? */
  inside(x: number, z: number): boolean;
  gravity: number;
  springs?: boolean;
  /** Extra lift here from somebody who is blowing, in metres a second. */
  breath?(x: number, z: number): number;
  /** The far valley, where slopes are steep, snow slides, water runs and wind rises. */
  out?: Outside;
}

export interface MeEvents {
  /** Hit water. `fall` is how far, in metres. */
  splash(at: Vector3, fall: number): void;
  land(at: Vector3, speed: number, on: 'grass' | 'wood' | 'stone'): void;
  /** The tail came down. `hold` in seconds. */
  slap(hold: number): void;
  hop(): void;
  launch(): void;
  bounce?(index: number): void;
  /** Down on the belly, and up again. */
  slide?(on: boolean): void;
  /** Skipped off water at this speed, for the nth time. */
  skim?(at: Vector3, speed: number, n: number): void;
  /** Ran into something that did not move. */
  bonk?(at: Vector3, speed: number): void;
  leaf?(open: boolean): void;
  /** Asked for the leaf in town, where nobody floats. */
  noWings?(): void;
  creak?(from: Throw): void;
  twang?(from: Throw): void;
  /** Landed in the leaves at the end of a throw. */
  heap?(at: Vector3): void;
  /** Picked up by the cloud, from the very bottom or from a tight spot. */
  cloud?(deep: boolean): void;
}

const RUN = 5.6, SWIM = 3.0, CARRY = 2.5, FLOAT = 0.62;
/** Give the tail a moment before the body rises into its wind-up pose. */
const REAR_AFTER = 0.17;
/** As fast as a wet animal can fall. */
const FALL_TOP = 48;
/** Under a leaf: how fast it goes when you do nothing, how much you can add or take away, and how it sinks. */
const LEAF = { go: 7.4, lean: 3.1, sink: 1.9, dive: 1.5, turn: 2.1 } as const;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const turnTo = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;

export class Me {
  readonly at = new Vector3();
  readonly vel = new Vector3();
  yaw = 0;
  pitch = 0;
  diving = false;
  turn = 0;
  wet = 0;
  mode: Mode = 'stand';
  /** gate: holding the lake back. ride: on the flume. free: anywhere. held: a scene has you, such as chewing. nest and slung: a sling has you. drift: a cloud has you. */
  state: 'gate' | 'ride' | 'free' | 'held' | 'nest' | 'slung' | 'drift' = 'gate';
  carrying = false;
  /** Metres a second with whatever it has hold of, if that is not a log. */
  pace = 0;
  sitting = false;
  /** Seconds the button has been down, or null. */
  holding: number | null = null;
  ride = 0;
  lean = 0;
  /** On the belly. `skims` counts skips off water, `tail` is the brake. */
  sliding: { t: number; slow: number; skims: number; tail: boolean; on: Stuff } | null = null;
  /** Hanging under the leaf. */
  leaf = false;
  /** Out in the valley, where the leaf opens and slopes are slopes. */
  outside = false;
  /** Metres of air under the feet. */
  above = 0;
  /** Up in the treetop, or on the way down from there: the leaf opens here too, whatever Bramble says about wings in town. */
  high = false;
  /** How briskly it walks here. In a small place full of teacups nobody runs. */
  brisk = 1;
  /** The sling or the cloud that has it, and for how long. */
  slung: { q: Throw; t: number } | null = null;
  drifting: { d: Drift; t: number } | null = null;
  /** What it stands on out here, for whoever draws the spray. */
  stuff: Stuff = 'turf';
  snow = 0;
  private land: Slope = { s: 0, x: 0, z: 0 };
  private onDeck = false;
  /** Metres a second it is slipping down a face it cannot stand on. */
  private slip = 0;
  private steepHere = false;
  private rolling = 0;
  private towed = false;
  private readonly wedge = { x: 0, z: 0, t: 0, ways: 0 };
  private springs = false;
  private speedAlong = 0;
  private slapping = 0;
  private flopping = 0;
  private dizzy = 0;
  private shaking = 0;
  private flail = false;
  private swimming = false;
  private grounded = true;
  private top = 0;
  private jumpHeld = false;
  private jumping = false;
  private jumpBuffer = 0;
  private edgeGrace = 0;

  jump(): void {
    if (this.state === 'slung' && this.slung!.t > 0.5) { this.leaveSling(); return; }
    if (this.state !== 'free') return;
    if (this.leaf) { this.shutLeaf(); return; }
    if (this.sliding && this.grounded) {
      // Off the belly, square to the ground: up on the flat, away from it on a steep face.
      const k = 5 / Math.sqrt(1 + this.land.s ** 2);
      this.vel.set(this.vel.x - this.land.x * this.land.s * k, Math.max(0, this.vel.y) * (1 - smoothstep(0.7, 1.2, this.land.s)) + k, this.vel.z - this.land.z * this.land.s * k);
      this.grounded = false; this.top = this.at.y; this.on.hop(); return;
    }
    if (this.inAir && this.edgeGrace <= 0 && !this.diving && this.above > 1.25) { if (this.outside) { this.openLeaf(); return; } if (this.above > 3.5 && !this.fromTop) this.on.noWings?.(); }
    this.jumpHeld = true;
    this.jumpBuffer = 0.12;
    this.tryJump();
  }
  jumpRelease(): void {
    this.jumpHeld = false;
    if (this.jumping && this.vel.y > 2.5) this.vel.y = 2.5;
  }
  private tryJump(): void {
    if (!this.jumpBuffer || (!this.grounded && !this.swimming && this.edgeGrace <= 0) || this.rolling > 0.2) return;
    if (this.steepHere && this.grounded) {
      // There is nothing to push up from on a cliff. It throws itself off, down and away.
      this.edgeGrace = this.jumpBuffer = 0; this.on.hop(); this.startSlide(2.4); return;
    }
    this.jumping = true;
    if (!this.diving) this.pitch = 0;
    this.sitting = false;
    this.holding = null;
    const spring = this.springs ? springAt(this.at.x, this.at.y, this.at.z) : null;
    this.vel.y = spring ? bounceSpeed(this.at.y, true) : this.carrying ? 4 : this.swimming ? 7 : 6.5;
    if (spring) this.on.bounce?.(spring.index);
    this.leave();
    this.edgeGrace = this.jumpBuffer = 0;
    this.on.hop();
  }
  /** After a splash the beaver finds its own way onto this stump. */
  private seek: Stump | null = null;
  private readonly on: MeEvents;
  constructor(on: MeEvents) { this.on = on; }

  get inWater(): boolean { return this.swimming; }
  get inAir(): boolean { return !this.grounded && !this.swimming; }
  /** What a tap on jump would do up here. */
  get jumpWould(): 'jump' | 'open' | 'let-go' { return this.leaf ? 'let-go' : this.leafReady ? 'open' : 'jump'; }
  get charge(): number { return this.holding === null ? 0 : Math.min(1.4, this.holding / 0.9); }
  get speed(): number { return this.speedAlong; }

  /** The stump underfoot, if any. */
  get stump(): Stump | null {
    if (this.inAir) return null;
    for (const s of ['A', 'B'] as const) { const [x, z] = stumpAt(s); if (Math.hypot(this.at.x - x, this.at.z - z) < 0.75 && this.at.y > POND.water - 0.1) return s; }
    return null;
  }

  press(): void {
    if (this.state !== 'free' || this.holding !== null || this.carrying || this.leaf) return;
    if (this.sliding) { this.sliding.tail = true; return; }
    if (this.slideReady) { this.startSlide(); return; }
    if (this.inAir) { this.flail = false; this.flopping = this.diving ? 12 : 0.6; if (this.diving) this.pitch = Math.round(this.pitch / (Math.PI * 2)) * Math.PI * 2; return; }
    this.sitting = false;
    this.holding = 0;
  }
  release(): void {
    if (this.sliding) this.sliding.tail = false;
    const hold = this.holding;
    if (hold === null) return;
    this.holding = null;
    if (this.state !== 'free' || this.carrying) return;
    this.slapping = 0.42;
    if (hold > 2) this.dizzy = 1.1;
    this.on.slap(hold);
  }

  hop(up: number): void {
    if (!this.grounded) return;
    this.vel.y = up;
    this.leave();
    this.on.hop();
  }
  /** The pond throws you. */
  thrown(height: number): void {
    this.sitting = false;
    this.holding = null;
    this.jumping = false;
    this.vel.y = launchSpeed(height);
    // The column leans a little towards the bell from the far side. On the near side it sets you down where you stood: on the stump, wave after wave.
    if (this.at.z < 0) this.vel.z -= 0.55;
    else { const [x, z] = stumpAt('A'), long = (2 * this.vel.y) / GRAVITY; if (Math.hypot(this.at.x - x, this.at.z - z) < 1.4) { this.vel.x += (x - this.at.x) / long; this.vel.z += (z - this.at.z) / long; } }
    this.leave();
    this.flail = true;
    this.on.launch();
  }
  private leave(): void { this.fromTop = this.at.y > BOOM.to[1] - 0.7 && this.at.z > BOOM.from[2] - 2.5; this.grounded = false; this.swimming = false; this.top = this.at.y; }
  /** The last thing underfoot was the top of the climb, so going over the edge is a dive. A bounce on the way up never is. */
  private fromTop = false;

  startRide(): void { this.state = 'ride'; this.ride = 0; this.speedAlong = 2; }
  // ---- the belly slide

  /** Would a press start a slide now? On anything steep, on snow while moving, or running downhill. */
  get slideReady(): boolean {
    if (!this.outside || this.state !== 'free' || !this.grounded || this.sliding || this.carrying || this.onDeck || this.rolling > 0) return false;
    const down = -(Math.sin(this.yaw) * this.land.x + Math.cos(this.yaw) * this.land.z) * this.land.s;
    return this.land.s > 0.45 || (this.snow > 0.5 && (this.speedAlong > 1.2 || this.land.s > 0.14)) || (this.speedAlong > 2.2 && down > 0.09);
  }
  private startSlide(hop = 2.1): void {
    // Nobody throws themselves up a hill.
    const uphill = (Math.sin(this.yaw) * this.land.x + Math.cos(this.yaw) * this.land.z) * this.land.s > 0.25, still = uphill || this.steepHere || (this.speedAlong < 1.2 && this.land.s > 0.12), a = still ? Math.atan2(-this.land.x, -this.land.z) : this.yaw, v = Math.min(26, Math.max(this.speedAlong, this.slip, 1.4) + SHOVE);
    this.vel.set(Math.sin(a) * v, hop, Math.cos(a) * v); this.yaw = a;
    this.sliding = { t: 0, slow: 0, skims: 0, tail: false, on: this.stuff };
    this.grounded = hop <= 0; this.swimming = this.sitting = this.jumping = this.flail = false; this.holding = null; this.top = this.at.y;
    this.slip = this.slapping = this.flopping = this.dizzy = this.shaking = 0;
    this.on.slide?.(true);
  }
  private endSlide(roll: number): void {
    this.sliding = null; this.rolling = roll; this.shaking = roll + 0.95; this.speedAlong = Math.hypot(this.vel.x, this.vel.z);
    this.on.slide?.(false);
  }
  private slideMove(dt: number, axis: { x: number; y: number }, camYaw: number, ground: Ground, out: Outside | null): void {
    const s = this.sliding!, { walk } = ground, hill = (x: number, z: number) => walk.hill(x, z), push = Math.min(1, Math.hypot(axis.x, axis.y));
    s.t += dt;
    const x0 = this.at.x, z0 = this.at.z, deck = walk.floor(x0, z0, this.at.y).on === 'wood', rel = camYaw + Math.atan2(-axis.x, axis.y) - Math.atan2(this.vel.x, this.vel.z);
    this.land = deck || !out ? { s: 0, x: 0, z: 0 } : out.slope(hill, x0, z0);
    const { on, snow } = out ? out.stuff(x0, z0, this.land.s) : { on: 'road' as const, snow: 0 };
    s.on = this.stuff = deck ? 'road' : on; this.snow = snow;
    const side = -Math.sin(rel) * push, back = Math.max(0, -Math.cos(rel)) * push;
    // In a trodden groove it keeps its belly down. Anywhere else every bump is a jump.
    const groove = this.above < 0.6 ? out?.groove(x0, z0, this.vel.x, this.vel.z) ?? null : null, hug = groove && s.on === 'ice' ? 0.4 : 0.04;
    if (this.grounded) {
      const v = slideStep({ vx: this.vel.x, vz: this.vel.z }, dt, this.land, s.on, side, back, s.tail, groove);
      this.vel.x = v.vx; this.vel.z = v.vz;
    } else {
      const v = Math.hypot(this.vel.x, this.vel.z) || 1, k = (side * 3.5 * dt) / v, { x: vx, z: vz } = this.vel;
      this.vel.x = vx - vz * k; this.vel.z = vz + vx * k;
    }
    let x = x0 + this.vel.x * dt, z = z0 + this.vel.z * dt;
    const [sx, sz] = walk.slide(x, z, this.at.y);
    if (Math.abs(sx - x) + Math.abs(sz - z) > 1e-4) { this.bump(sx - x, sz - z); x = sx; z = sz; }
    if (walk.ledge(x, z, this.at.y)) { this.bump(x0 - x, z0 - z); x = x0; z = z0; }
    // A bank is a ramp. A cliff is a wall.
    const went = Math.hypot(x - x0, z - z0), wall = hill(x, z) - Math.max(this.at.y, hill(x0, z0));
    if (out && !deck && went > 1e-5 && wall > 0.05 && wall / went > 1.5) { const up = out.slope(hill, x, z); this.bump(-up.x, -up.z); x = x0; z = z0; }
    if (!ground.inside(x, z)) { this.bump(x0 - x, z0 - z); x = x0; z = z0; }
    if (!this.sliding) return;
    this.at.x = x; this.at.z = z;
    const floor = walk.floor(x, z, this.at.y), was = this.at.y, speed = Math.hypot(this.vel.x, this.vel.z), lie = (floor.y - was) / dt, fly = was + this.vel.y * dt - 0.5 * GRAVITY * dt * dt;
    if (this.grounded && fly <= floor.y + hug) { this.at.y = floor.y; this.vel.y = clamp(lie, -FALL_TOP, 14); }
    else if (!this.grounded && fly <= floor.y) {
      const hit = Math.max(0, lie - this.vel.y);
      this.at.y = floor.y; this.grounded = true; this.vel.y = Math.min(0, this.land.s * (this.vel.x * this.land.x + this.vel.z * this.land.z)); s.skims = 0;
      if (hit > 2.2) this.on.land(this.at, hit * 0.62, floor.on);
    } else {
      if (this.grounded) this.top = was;
      this.grounded = false; this.vel.y = Math.max(-FALL_TOP, this.vel.y - GRAVITY * dt); this.at.y = fly; this.top = Math.max(this.top, fly);
    }
    this.above = this.at.y - floor.y;
    const surface = ground.water(x, z);
    if (surface !== null && this.at.y < surface + 0.03 && floor.y < surface - 0.22) {
      if (speed > SKIM && this.vel.y > -speed * 1.1) {
        // Flat and fast enough: across it goes, like a stone, a little shorter every time.
        this.at.y = surface + 0.04; this.vel.set(this.vel.x * 0.87, 1.5 + speed * 0.13, this.vel.z * 0.87); this.grounded = false; this.wet = 1; s.skims++;
        this.on.skim?.(this.at, speed, s.skims);
      } else {
        this.sliding = null; this.speedAlong = Math.min(speed, 4); this.on.slide?.(false);
        this.enterWater(Math.max(1.3, this.top - surface)); this.lean = this.turn = 0; this.mode = this.pickMode(0);
        return;
      }
    }
    if (speed > 0.6) this.face(Math.atan2(this.vel.x, this.vel.z), dt, 11);
    this.lean += (clamp(side * 0.75 - this.turn * 0.25, -1, 1) - this.lean) * (1 - Math.exp(-8 * dt));
    this.speedAlong = speed;
    if (this.above > 7 && this.vel.y < -15) { this.sliding = null; this.flail = true; this.on.slide?.(false); this.mode = 'flail'; return; }
    const falls = this.land.s / Math.sqrt(1 + this.land.s ** 2) > 0.34;
    s.slow = speed < SLIDE_END && this.grounded && !falls ? s.slow + dt : 0;
    if (s.slow > 0.14 || (s.tail && speed < 2.2 && this.grounded)) this.endSlide(s.t > 1.4 ? 0.7 : 0.3);
    this.mode = this.sliding ? 'slide' : 'roll';
  }
  /** Knocked back along (nx, nz). */
  private bump(nx: number, nz: number): void {
    const l = Math.hypot(nx, nz);
    if (l < 1e-6) return;
    nx /= l; nz /= l;
    const into = -(this.vel.x * nx + this.vel.z * nz);
    if (into <= 0) return;
    const back = into * (into > 5 ? 1.42 : 1.02);
    this.vel.x += nx * back; this.vel.z += nz * back;
    if (into < 5) return;
    this.on.bonk?.(this.at, into);
    if (into > 13) { this.endSlide(0.7); this.shaking = 0; this.dizzy = 1.9; this.mode = 'roll'; } else { this.vel.y = Math.max(this.vel.y, 2 + into * 0.12); this.grounded = false; }
  }
  private face(yaw: number, dt: number, rate: number): void { const was = this.yaw; this.yaw = turnTo(this.yaw, yaw, 1 - Math.exp(-rate * dt)); this.turn = wrap(this.yaw - was) / dt; }
  /** Coming down fast on snow or on a slope, a beaver does not stop. It goes on, on its belly. */
  private steepLanding(out: Outside, walk: Walk): boolean {
    this.land = out.slope((x, z) => walk.hill(x, z), this.at.x, this.at.z);
    ({ on: this.stuff, snow: this.snow } = out.stuff(this.at.x, this.at.z, this.land.s));
    const down = -(this.vel.x * this.land.x + this.vel.z * this.land.z);
    if (this.carrying || down < 3.4 || !(this.land.s > 0.6 || (this.snow > 0.5 && this.land.s > 0.3))) return false;
    this.speedAlong = Math.hypot(this.vel.x, this.vel.z); this.yaw = Math.atan2(this.vel.x, this.vel.z); this.startSlide(0); this.mode = 'slide';
    return true;
  }

  // ---- the valley under its feet

  /** Walking on the valley's own ground: slower uphill, not at all up a cliff, and back down it if it tries. */
  private tread(dt: number, out: Outside, ground: Ground): void {
    const { walk } = ground, hill = (x: number, z: number) => walk.hill(x, z), { x, z } = this.at;
    this.onDeck = walk.floor(x, z, this.at.y).on === 'wood';
    if (this.onDeck) { this.slip = 0; this.steepHere = false; this.land = { s: 0, x: 0, z: 0 }; return; }
    const land = this.land = out.slope(hill, x, z), { on, snow } = out.stuff(x, z, land.s), limit = limitOn(snow);
    this.stuff = on; this.snow = snow;
    this.steepHere = tooSteep(hill, x, z, land, limit);
    this.slip = this.steepHere ? Math.min(14, this.slip + ((GRAVITY * land.s) / (1 + land.s ** 2)) * 0.8 * dt + 0.6 * dt) : Math.max(0, this.slip - 16 * dt);
    let { x: vx, z: vz } = this.vel;
    const v = Math.hypot(vx, vz);
    if (v > 0.01) {
      const look = 0.5, rises = (gx: number, gz: number) => (walk.floor(x + gx * look, z + gz * look, this.at.y).on === 'wood' ? 0 : (hill(x + gx * look, z + gz * look) - hill(x, z)) / look), rise = rises(vx / v, vz / v);
      if (rise > limit || this.steepHere) {
        // Whatever part of the step goes up the face is lost. What is left goes along it.
        const up = this.steepHere ? land : out.slope(hill, x + (vx / v) * look, z + (vz / v) * look), into = Math.max(0, vx * up.x + vz * up.z);
        vx -= up.x * into; vz -= up.z * into;
        const left = Math.hypot(vx, vz);
        if (left < 0.4 || rises(vx / left, vz / left) > limit) vx = vz = 0;
        this.speedAlong = Math.min(this.speedAlong, Math.max(1.2, Math.hypot(vx, vz)));
      } else if (rise > 0.3) { const k = 1 - 0.5 * smoothstep(0.3, limit, rise); vx *= k; vz *= k; }
    }
    this.vel.x = vx - land.x * this.slip; this.vel.z = vz - land.z * this.slip;
    if (this.slip > 3.6 && !this.carrying) { this.speedAlong = this.slip; this.yaw = Math.atan2(-land.x, -land.z); this.startSlide(0); }
  }
  /** Flying or jumping, a cliff is a wall: go along it, never through it and never up it. */
  private offTheRock(x: number, z: number, ground: Ground, out: Outside): [number, number] {
    const hill = (a: number, b: number) => ground.walk.hill(a, b), dx = x - this.at.x, dz = z - this.at.z;
    if (Math.hypot(dx, dz) < 1e-6 || hill(x, z) < this.at.y + 0.3) return [x, z];
    const up = out.slope(hill, x, z), into = this.vel.x * up.x + this.vel.z * up.z;
    if (up.s < 0.8 || into <= 0) return [x, z];
    this.vel.x -= up.x * into * 1.15; this.vel.z -= up.z * into * 1.15;
    const k = dx * up.x + dz * up.z, nx = x - up.x * k, nz = z - up.z * k;
    return hill(nx, nz) < this.at.y + 0.3 ? [nx, nz] : [this.at.x - up.x * 0.02, this.at.z - up.z * 0.02];
  }
  /** Running water has its own idea of where a swimmer is going. */
  private carried(dt: number, out: Outside, ground: Ground): void {
    const c = out.current(this.at.x, this.at.z);
    if (!c) return;
    const [x, z] = ground.walk.slide(this.at.x + c[0] * dt, this.at.z + c[1] * dt, this.at.y);
    if (ground.inside(x, z)) { this.at.x = x; this.at.z = z; }
  }
  /** Pushing every which way and getting nowhere, far from a road. After a while a cloud comes and helps. */
  private wedged(dt: number, push: number, heading: number): boolean {
    const w = this.wedge;
    if (Math.hypot(this.at.x - w.x, this.at.z - w.z) > 1.5) { w.x = this.at.x; w.z = this.at.z; w.t = w.ways = 0; return false; }
    if (push < 0.4) return false;
    w.t += dt; w.ways |= 1 << Math.floor(((wrap(heading) + Math.PI) / (Math.PI * 2)) * 7.999);
    if (w.t < 5 || [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => w.ways & (1 << k)).length < 4 || (roadAt(this.at.x, this.at.z)?.d ?? 99) < 2.5) return false;
    w.t = w.ways = 0; this.startDrift();
    return true;
  }

  // ---- the leaf

  /** Is there air enough under it, and is it outside town? */
  get leafReady(): boolean { return this.outside && !this.leaf && (this.state === 'slung' ? this.slung!.t > 0.5 : this.state === 'free' && !this.towed && this.inAir && this.edgeGrace <= 0 && !this.diving && this.above > 1.25); }
  private openLeaf(): void {
    if (this.sliding) { this.sliding = null; this.on.slide?.(false); }
    this.leaf = true; this.flail = this.jumping = this.jumpHeld = this.grounded = this.swimming = false; this.flopping = this.slapping = 0; this.holding = null;
    this.vel.y = Math.min(this.vel.y, 1);
    if (Math.hypot(this.vel.x, this.vel.z) > 1) this.yaw = turnTo(this.yaw, Math.atan2(this.vel.x, this.vel.z), 0.6);
    this.on.leaf?.(true);
  }
  private shutLeaf(): void { this.leaf = false; this.top = this.at.y; this.flail = this.above > 9; this.on.leaf?.(false); }
  private leafMove(dt: number, axis: { x: number; y: number }, camYaw: number, ground: Ground, out: Outside | null): void {
    if (!out) { this.shutLeaf(); this.on.noWings?.(); this.mode = 'air'; return; }
    const { walk } = ground, push = Math.min(1, Math.hypot(axis.x, axis.y)), rel = wrap(camYaw + Math.atan2(-axis.x, axis.y) - this.yaw), along = Math.cos(rel) * push, side = Math.sin(rel) * push;
    const wind = out.lift(this.at.x, this.at.y, this.at.z), was = this.yaw;
    // It hangs under the leaf and swings its own weight round. Leaning back slows it, leaning forward tips the leaf over.
    this.yaw += side * LEAF.turn * dt;
    this.turn = wrap(this.yaw - was) / dt;
    this.lean += (clamp(-side, -1, 1) - this.lean) * (1 - Math.exp(-4.5 * dt));
    // In rising wind it hardly moves along at all unless you ask it to, and so it stays in.
    const go = wind ? 1.6 + 5 * along : LEAF.go + LEAF.lean * along, now = Math.hypot(this.vel.x, this.vel.z), v = now + (go - now) * (1 - Math.exp(-(wind ? 2.6 : now > go + 3 ? 1.15 : 1.9) * dt));
    const dir = now > 0.5 ? turnTo(Math.atan2(this.vel.x, this.vel.z), this.yaw, 1 - Math.exp(-3.4 * dt)) : this.yaw;
    this.vel.x = Math.sin(dir) * v; this.vel.z = Math.cos(dir) * v;
    let sink = -(LEAF.sink + LEAF.dive * Math.max(0, along) + Math.abs(side) * 0.5);
    sink += ground.breath?.(this.at.x, this.at.z) ?? 0;
    if (wind) { sink += wind.up; this.at.x += wind.x * 2.4 * dt; this.at.z += wind.z * 2.4 * dt; }
    this.vel.y += (sink - this.vel.y) * (1 - Math.exp(-(this.vel.y < sink ? 4.2 : 2.6) * dt));
    let [x, z] = walk.slide(this.at.x + this.vel.x * dt, this.at.z + this.vel.z * dt, this.at.y);
    [x, z] = this.offTheRock(x, z, ground, out);
    if (ground.inside(x, z)) { this.at.x = x; this.at.z = z; }
    this.at.y += this.vel.y * dt;
    const floor = walk.floor(this.at.x, this.at.z, this.at.y), surface = ground.water(this.at.x, this.at.z), speed = Math.hypot(this.vel.x, this.vel.z);
    this.above = this.at.y - floor.y; this.speedAlong = speed; this.mode = 'glide';
    if (surface !== null && this.at.y < surface - 0.1 && floor.y < surface - 0.3) { this.above = 0; this.shutLeaf(); this.enterWater(1.4); this.mode = this.pickMode(0); }
    else if (this.at.y <= floor.y) {
      const hit = -this.vel.y;
      this.above = 0; this.shutLeaf();
      this.at.y = floor.y; this.vel.y = 0; this.grounded = true;
      this.on.land(this.at, Math.max(1.5, hit), floor.on);
      if (floor.on === 'wood' || !this.steepLanding(out, walk)) { this.speedAlong = Math.min(RUN, speed); this.mode = 'run'; }
    }
  }

  // ---- slings, clouds, and a friend's paw

  /** Into the nest of moss. The tree goes down by itself, and then it does not. */
  sitIn(q: Throw): void {
    if (this.sliding) this.on.slide?.(false);
    this.state = 'nest'; this.slung = { q, t: 0 }; this.vel.set(0, 0, 0); this.sliding = null; this.holding = null;
    this.sitting = this.leaf = this.diving = this.swimming = false; this.speedAlong = this.pitch = this.rolling = this.slip = 0;
    this.on.creak?.(q);
  }
  /** Something much bigger has you. Along this arc, whatever you were doing. */
  shoot(q: Throw): void {
    this.place(...q.from, q.yaw);
    this.state = 'slung'; this.slung = { q, t: 0 }; this.grounded = this.sitting = false; this.holding = null; this.top = q.from[1]; this.wet = 1; this.mode = 'fling';
  }
  private stepSling(dt: number, ground: Ground): void {
    const s = this.slung!, { q } = s;
    s.t += dt;
    if (this.state === 'nest') {
      const down = smoothstep(0, 1.05, s.t), [x, y, z] = q.from, k = 1 - Math.exp(-12 * dt);
      this.at.set(lerp(this.at.x, x, k), lerp(this.at.y, y - NEST.down + lerp(NEST.up, NEST.down, down), k), lerp(this.at.z, z, k));
      this.face(q.yaw, dt, 9); this.mode = 'nest';
      if (s.t >= WIND_UP) { this.state = 'slung'; s.t = 0; this.top = this.at.y; this.mode = 'fling'; this.on.twang?.(q); }
      return;
    }
    const at = throwAt(q, s.t), v = throwSpeed(q, s.t);
    this.at.set(...at); this.vel.set(...v); this.speedAlong = Math.hypot(v[0], v[2]); this.yaw = q.yaw; this.turn = 0; this.mode = 'fling'; this.top = Math.max(this.top, at[1]);
    this.above = at[1] - ground.walk.hill(at[0], at[2]); this.outside = ground.out?.here(at[0], at[2]) ?? false;
    if (s.t < q.time) return;
    this.slung = null; this.state = 'free'; this.speedAlong = this.above = 0; this.vel.set(0, -8, 0);
    if (q.pond) { this.at.y = POND.water - 0.26; this.enterWater(12); this.flopping = 0.35; this.mode = 'flop'; return; }
    this.grounded = true; this.swimming = this.flail = false; this.vel.y = 0; this.flopping = 0.8; this.shaking = 1.8; this.mode = 'flop';
    this.on.heap?.(this.at);
  }
  /** Out of the arc and under the leaf, anywhere on the way. */
  private leaveSling(): void {
    if (!this.outside) { this.on.noWings?.(); return; }
    this.slung = null; this.state = 'free'; this.openLeaf();
  }
  private startDrift(): void {
    const d = driftHome([this.at.x, this.at.y, this.at.z]);
    if (this.sliding) this.on.slide?.(false);
    if (this.leaf) this.on.leaf?.(false);
    this.state = 'drift'; this.drifting = { d, t: 0 }; this.sliding = null; this.holding = null; this.vel.set(0, 0, 0);
    this.leaf = this.swimming = this.flail = this.diving = this.grounded = false; this.pitch = this.slip = this.rolling = 0;
    this.on.cloud?.(d.deep);
  }
  private stepDrift(dt: number): void {
    const s = this.drifting!, { x, y, z } = this.at, at = driftAt(s.d, (s.t += dt));
    this.at.set(...at); this.vel.set(at[0] - x, at[1] - y, at[2] - z).divideScalar(Math.max(dt, 1e-3)); this.speedAlong = Math.hypot(this.vel.x, this.vel.z);
    this.face(s.d.yaw, dt, 1.1); this.mode = 'drift';
    if (s.t < s.d.time) return;
    this.place(...s.d.to, this.yaw); this.shaking = 0.8; this.mode = 'shake';
  }
  /** Whoever holds a paw goes where it goes: on its belly, under its leaf, through the air. */
  tow(to: { x: number; y: number; z: number }, yaw: number, mode: Mode, vy: number, dt: number): void {
    const k = this.towed ? 1 - Math.exp(-14 * dt) : Math.min(1, dt * 5), x = to.x + Math.cos(yaw) * 0.95, z = to.z - Math.sin(yaw) * 0.95, { x: x0, z: z0 } = this.at;
    this.at.set(lerp(x0, x, k), lerp(this.at.y, to.y, k), lerp(z0, z, k));
    this.vel.set((this.at.x - x0) / dt, vy, (this.at.z - z0) / dt);
    this.towed = true; this.state = 'free'; this.sliding = null; this.holding = null; this.top = this.at.y;
    this.leaf = this.swimming = this.grounded = this.flail = this.jumping = this.sitting = false;
    this.speedAlong = Math.hypot(this.vel.x, this.vel.z); this.face(yaw, dt, 10); this.mode = mode;
  }
  /** The friend is back on its feet, or let go. */
  untow(): void { this.towed = false; }
  get beingTowed(): boolean { return this.towed; }

  /** Put the beaver somewhere, standing. */
  place(x: number, y: number, z: number, yaw: number): void {
    this.pitch = 0; this.diving = false; this.springs = false; this.flopping = 0;
    this.jumpBuffer = this.edgeGrace = 0; this.jumpHeld = this.jumping = false;
    if (this.sliding) this.on.slide?.(false);
    this.sliding = this.slung = this.drifting = null; this.leaf = this.towed = this.steepHere = false; this.slip = this.rolling = this.above = this.lean = 0; this.wedge.t = 0;
    this.at.set(x, y, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.state = 'free'; this.grounded = true; this.swimming = false; this.flail = false; this.seek = null; this.speedAlong = 0;
  }
  climbOnto(s: Stump | null): void { this.seek = s; }
  /** Somebody or something else moves it for a while. */
  hold(mode: Mode): void {
    if (this.sliding) this.on.slide?.(false);
    this.place(this.at.x, this.at.y, this.at.z, this.yaw);
    this.state = 'held'; this.mode = mode; this.sitting = false; this.holding = null;
  }
  /** Out of the clouds, head first, with a leaf at the ready. */
  dropIn(x: number, y: number, z: number, yaw: number, down = 16): void {
    this.place(x, y, z, yaw);
    this.vel.set(0, -down, 0); this.grounded = false; this.flail = true; this.high = true; this.top = y; this.above = y; this.mode = 'flail';
  }

  /** Landed in something that gave: over on its belly for a moment, and not dizzy. */
  soft(): void { this.dizzy = 0; this.flopping = 0.34; }

  carryOnHill(from: Hill, to: Hill, dt: number): void {
    if (this.state === 'slung' && this.vel.y < 0) {
      const y = hillFloor(to,this.at);
      if (this.at.y >= y && this.at.y + this.vel.y*dt <= y) {
        this.place(this.at.x,y,this.at.z,this.yaw);
        this.on.heap?.(this.at);
      }
    }
    if (this.state !== 'free' || this.towed) return;
    if (this.grounded) this.yaw = ride(from,to,this.at,this.yaw);
    breeze(to,this.at,dt);
  }

  step(dt: number, axis: { x: number; y: number }, camYaw: number, ground: Ground): void {
    if (this.holding !== null) this.holding += dt;
    for (const k of ['slapping', 'flopping', 'dizzy', 'shaking'] as const) this[k] = Math.max(0, this[k] - dt);
    this.wet = Math.max(0, this.wet - dt / (this.shaking > 0 ? 2 : 34));
    if (this.state === 'ride') { this.stepRide(dt, axis); return; }
    if (this.state === 'nest' || this.state === 'slung') { this.stepSling(dt, ground); return; }
    if (this.state === 'drift') { this.stepDrift(dt); return; }
    if (this.state !== 'free') { this.speedAlong = 0; this.turn = 0; return; }
    if (this.towed) return;
    this.high = this.at.y > 44 || (this.high && (this.inAir || this.leaf));
    const out = ground.out && (this.high || ground.out.here(this.at.x, this.at.z)) ? ground.out : null;
    this.outside = !!out;
    if (out && inClouds(this.at.x, this.at.y, this.at.z)) { this.startDrift(); this.stepDrift(dt); return; }
    if (this.sliding) { this.slideMove(dt, axis, camYaw, ground, out); return; }
    if (this.leaf) { this.leafMove(dt, axis, camYaw, ground, out); return; }
    this.lean *= Math.exp(-6 * dt);

    this.springs = ground.springs ?? false;
    // Hopping on the plank is still walking. Past its end, or below it, there is only the pond.
    if (ground.springs && this.inAir && this.fromTop && this.at.y > 12 && this.at.z > -13 && this.at.z < 2 && (this.at.z > BOOM.to[2] - 0.15 || this.at.y < BOOM.to[1] - 0.6)) this.diving = true;
    if (this.diving && this.inAir) { this.yaw += axis.x * dt * 3; if (this.flopping <= 0) this.pitch += axis.y * dt * 5; }
    this.edgeGrace = this.grounded ? 0.1 : Math.max(0, this.edgeGrace - dt);
    this.tryJump();
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    let ax = axis.x, ay = axis.y, push = Math.min(1, Math.hypot(ax, ay));
    let heading = camYaw + Math.atan2(-ax, ay);
    if (push > 0.05) { this.seek = null; this.sitting = false; }
    else if (this.seek) {
      const [sx, sz] = stumpAt(this.seek), d = Math.hypot(sx - this.at.x, sz - this.at.z);
      if (d < 0.12 && !this.swimming && this.grounded) { this.seek = null; } else { heading = Math.atan2(sx - this.at.x, sz - this.at.z); push = Math.min(1, 0.35 + d); }
    }
    const rooted = this.holding !== null || this.slapping > 0.12 || this.dizzy > 0 || this.sitting;
    if ((rooted && !this.swimming) || this.rolling > 0) push = 0;
    this.rolling = Math.max(0, this.rolling - dt);
    const top = (this.swimming ? SWIM : this.pace || (this.carrying ? CARRY : RUN)) * this.brisk;
    const target = push * top, was = this.yaw;
    if (push > 0.05 && !this.diving) this.yaw = turnTo(this.yaw, heading, 1 - Math.exp(-(this.inAir ? 4 : 12) * dt));
    // Standing on a stump, a beaver faces whoever it is playing with.
    const on = push < 0.05 && !this.swimming ? this.stump : null;
    if (on) this.yaw = turnTo(this.yaw, on === 'A' ? Math.PI : 0, 1 - Math.exp(-5 * dt));
    this.turn = Math.atan2(Math.sin(this.yaw - was), Math.cos(this.yaw - was)) / dt;
    if (this.inAir) {
      // You can steer a fall, but not much.
      const cap = Math.max(4.2, Math.hypot(this.vel.x, this.vel.z));
      this.vel.x += Math.sin(heading) * push * 7 * dt; this.vel.z += Math.cos(heading) * push * 7 * dt;
      const h = Math.hypot(this.vel.x, this.vel.z);
      if (h > cap) { this.vel.x *= cap / h; this.vel.z *= cap / h; }
      this.speedAlong = Math.hypot(this.vel.x, this.vel.z);
    } else {
      this.speedAlong += (target - this.speedAlong) * (1 - Math.exp(-(target > this.speedAlong ? 9 : 13) * dt));
      if (this.rolling > 0) this.speedAlong = Math.max(this.speedAlong, 3.4 * this.rolling);
      this.vel.x = Math.sin(this.yaw) * this.speedAlong; this.vel.z = Math.cos(this.yaw) * this.speedAlong;
      if (out && this.swimming) this.carried(dt, out, ground);
      else if (out) this.tread(dt, out, ground);
      if (this.sliding) { this.mode = 'slide'; return; }
    }
    if (out && !this.high && this.wedged(dt, push, heading)) { this.stepDrift(dt); return; }

    const { walk } = ground;
    let x = this.at.x + this.vel.x * dt, z = this.at.z + this.vel.z * dt;
    [x, z] = walk.slide(x, z, this.at.y);
    const step = this.swimming ? 1.35 : 0.55;
    // A ledge at chest height is a wall unless you swim up to it, when it is a bank to climb.
    if (!this.swimming && walk.ledge(x, z, this.at.y, step)) {
      if (!walk.ledge(x, this.at.z, this.at.y, step)) z = this.at.z; else if (!walk.ledge(this.at.x, z, this.at.y, step)) x = this.at.x; else { x = this.at.x; z = this.at.z; }
    }
    if (out && this.inAir) [x, z] = this.offTheRock(x, z, ground, out);
    if (ground.inside(x, z)) { this.at.x = x; this.at.z = z; }

    const surface = ground.water(this.at.x, this.at.z), floor = walk.floor(this.at.x, this.at.z, this.at.y, step);
    this.above = Math.max(0, this.at.y - floor.y);
    if (this.swimming) this.swimStep(dt, surface, floor.y, walk);
    else if (this.grounded) {
      if (walk.hillNow && floor.on === 'wood' && Math.abs(floor.y-this.at.y)<.85 && floor.y===hillFloor(walk.hillNow,this.at)) this.at.y=floor.y;
      else if (floor.y < this.at.y - 0.45) { this.vel.y = 0; this.leave(); }
      else {
        this.at.y += (floor.y - this.at.y) * (1 - Math.exp(-22 * dt));
        if (surface !== null && this.at.y < surface - FLOAT - 0.02) this.enterWater(0);
      }
    } else {
      this.vel.y -= GRAVITY * ground.gravity * dt;
      if (out) this.vel.y = Math.max(-FALL_TOP, this.vel.y);
      this.at.y += this.vel.y * dt;
      this.top = Math.max(this.top, this.at.y);
      if ((!this.jumping || this.vel.y <= 0) && surface !== null && this.at.y < surface - 0.25 && floor.y < surface - 0.3) this.enterWater(this.top - surface);
      else if (this.diving && this.vel.y < 0 && surface !== null && this.at.y <= floor.y && floor.y > surface - 0.3 && floor.y < surface + 0.6) {
        // A high dive knocks past the low floating stumps rather than ending in a dry stand.
        this.at.y = surface - 0.26; this.enterWater(this.top - surface);
      }
      else if (this.vel.y <= 0 && this.at.y <= floor.y) {
        const hit = -this.vel.y;
        this.at.y = floor.y; this.vel.y = 0; this.grounded = true; this.jumping = false;
        if (hit > 9 || this.flail) { this.flopping = 0.5; if (hit > 11) this.dizzy = 1; }
        this.flail = false;
        this.on.land(this.at, hit, floor.on);
        if (out && floor.on !== 'wood' && this.steepLanding(out, walk)) return;
        const spring = ground.springs ? springAt(this.at.x, this.at.y, this.at.z) : null;
        if (spring && !spring.rest) { this.dizzy = this.flopping = 0; this.vel.y = bounceSpeed(this.at.y, this.jumpBuffer > 0); this.jumping = false; this.leave(); this.on.bounce?.(spring.index); }
        if ((!spring || spring.rest) && this.diving) { this.diving = false; this.pitch = 0; }
      }
    }
    this.tryJump();
    if (this.jumping && !this.jumpHeld && this.jumpBuffer === 0 && !this.flail && this.vel.y > 2.5) this.vel.y = 2.5;
    this.mode = this.pickMode(push);
  }

  private enterWater(fall: number): void {
    const flatEntry = this.diving && this.flopping > 0;
    this.swimming = true; this.grounded = false; this.wet = 1; this.flail = false; this.flopping = fall > 1.2 ? 0.35 : 0;
    this.on.splash(this.at, Math.max(0, fall));
    if (flatEntry) this.pitch = Math.round(this.pitch / (Math.PI * 2)) * Math.PI * 2 + Math.PI / 2;
    this.diving = false;
    this.vel.y *= 0.42;
  }

  private swimStep(dt: number, surface: number | null, floor: number, walk: Walk): void {
    if (surface === null) { this.swimming = false; this.grounded = floor > this.at.y - 0.5; if (!this.grounded) this.leave(); return; }
    this.wet = 1;
    const rest = surface - FLOAT;
    this.vel.y += ((rest - this.at.y) * 26 - this.vel.y * 6.2) * dt;
    this.at.y = Math.max(floor > surface - 0.2 ? this.at.y : floor, this.at.y + this.vel.y * dt);
    const ahead = walk.floor(this.at.x + Math.sin(this.yaw) * 0.42, this.at.z + Math.cos(this.yaw) * 0.42, surface, 0.75).y;
    if (floor > surface - 0.2) { this.at.y += (floor - this.at.y) * (1 - Math.exp(-14 * dt)); if (floor - this.at.y < 0.12) { this.climbOut(floor); } }
    else if (ahead > surface - 0.2 && this.speedAlong > 0.6 && this.at.y > rest - 0.3) { this.vel.y = 4.4; this.at.y = Math.max(this.at.y, surface - 0.5); this.swimming = false; this.leave(); }
    else if (floor > rest - 0.02) { this.climbOut(floor); }
  }
  private climbOut(floor: number): void { this.swimming = false; this.grounded = true; this.at.y = floor; this.vel.y = 0; this.shaking = 0.9; }

  private stepRide(dt: number, axis: { x: number }): void {
    this.lean += (axis.x - this.lean) * (1 - Math.exp(-6 * dt));
    this.speedAlong += (8.6 - this.speedAlong) * (1 - Math.exp(-1.9 * dt));
    this.ride += this.speedAlong * dt;
    if (this.ride >= RIDE_LENGTH) {
      // Off the lip: the exact throw that lands beside the near stump.
      this.at.set(...RIDE_LIP);
      this.vel.set((RIDE_SPLASH[0] - RIDE_LIP[0]) / RIDE_AIR, (RIDE_SPLASH[1] - RIDE_LIP[1]) / RIDE_AIR + 0.5 * GRAVITY * RIDE_AIR, (RIDE_SPLASH[2] - RIDE_LIP[2]) / RIDE_AIR);
      this.yaw = Math.atan2(this.vel.x, this.vel.z);
      this.state = 'free'; this.leave(); this.flail = true; this.wet = 1;
      this.on.launch();
      return;
    }
    const { at, dir } = rideAt(this.ride), was = this.yaw;
    this.yaw = Math.atan2(dir[0], dir[2]);
    this.turn = Math.atan2(Math.sin(this.yaw - was), Math.cos(this.yaw - was)) / dt;
    const side = this.lean * 0.32;
    this.at.set(at[0] - Math.cos(this.yaw) * side, at[1] + 0.12 + Math.abs(side) * 0.3, at[2] + Math.sin(this.yaw) * side);
    this.wet = 1;
    this.mode = 'ride';
  }

  private pickMode(push: number): Mode {
    if (this.rolling > 0) return 'roll';
    if (this.inAir) return this.flopping > 0 ? 'flop' : this.flail ? 'flail' : 'air';
    if (this.slapping > 0) return 'slap';
    if (this.dizzy > 0) return 'dizzy';
    if (this.holding !== null && this.holding > REAR_AFTER) return 'rear';
    if (this.swimming) return this.flopping > 0 ? 'flop' : 'swim';
    if (this.flopping > 0) return 'flop';
    if (this.carrying) return 'carry';
    if (this.sitting) return 'sit';
    if (this.slip > 1) return 'slip';
    if (this.shaking > 0 && push < 0.1) return 'shake';
    return this.speedAlong > 3.6 ? 'run' : this.speedAlong > 0.25 ? 'walk' : 'stand';
  }
}
