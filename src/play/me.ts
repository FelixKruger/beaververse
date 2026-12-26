// The body: how a small, heavy, wet animal moves. No drawing and no network here.
import { bounceSpeed, springAt } from '../../shared/flop.ts';
import { Vector3 } from 'three';
import type { Walk } from '../engine/walk.ts';
import type { Mode } from '../../shared/protocol.ts';
import { GRAVITY, launchSpeed, POND, stumpAt } from '../../shared/pond.ts';
import type { Stump } from '../../shared/pond.ts';
import { BOOM, RIDE_AIR, RIDE_LENGTH, RIDE_LIP, RIDE_SPLASH, rideAt } from '../../shared/plan.ts';

/** What the body needs to know about where it is. */
export interface Ground {
  walk: Walk;
  /** Height of the water surface here, or null on dry land. */
  water(x: number, z: number): number | null;
  /** Can a beaver be here at all? */
  inside(x: number, z: number): boolean;
  gravity: number;
  springs?: boolean;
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
}

const RUN = 5.6, SWIM = 3.0, CARRY = 2.5, FLOAT = 0.62;
/** Give the tail a moment before the body rises into its wind-up pose. */
const REAR_AFTER = 0.17;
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
  /** gate: holding the lake back. ride: on the flume. free: anywhere. held: a scene has you, such as chewing. */
  state: 'gate' | 'ride' | 'free' | 'held' = 'gate';
  carrying = false;
  sitting = false;
  /** Seconds the button has been down, or null. */
  holding: number | null = null;
  ride = 0;
  lean = 0;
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
    if (this.state !== 'free') return;
    this.jumpHeld = true;
    this.jumpBuffer = 0.12;
    this.tryJump();
  }
  jumpRelease(): void {
    this.jumpHeld = false;
    if (this.jumping && this.vel.y > 2.5) this.vel.y = 2.5;
  }
  private tryJump(): void {
    if (!this.jumpBuffer || (!this.grounded && !this.swimming && this.edgeGrace <= 0)) return;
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
  get charge(): number { return this.holding === null ? 0 : Math.min(1.4, this.holding / 0.9); }
  get speed(): number { return this.speedAlong; }

  /** The stump underfoot, if any. */
  get stump(): Stump | null {
    if (this.inAir) return null;
    for (const s of ['A', 'B'] as const) { const [x, z] = stumpAt(s); if (Math.hypot(this.at.x - x, this.at.z - z) < 0.75 && this.at.y > POND.water - 0.1) return s; }
    return null;
  }

  press(): void {
    if (this.state !== 'free' || this.holding !== null || this.carrying) return;
    if (this.inAir) { this.flail = false; this.flopping = this.diving ? 12 : 0.6; if (this.diving) this.pitch = Math.round(this.pitch / (Math.PI * 2)) * Math.PI * 2; return; }
    this.sitting = false;
    this.holding = 0;
  }
  release(): void {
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
    // The column leans a little, towards the bell from the far side and home from the near one.
    this.vel.z += this.at.z < 0 ? -0.55 : 0.35;
    this.leave();
    this.flail = true;
    this.on.launch();
  }
  private leave(): void { this.fromTop = this.at.y > BOOM.to[1] - 0.7 && this.at.z > BOOM.from[2] - 2.5; this.grounded = false; this.swimming = false; this.top = this.at.y; }
  /** The last thing underfoot was the top of the climb, so going over the edge is a dive. A bounce on the way up never is. */
  private fromTop = false;

  startRide(): void { this.state = 'ride'; this.ride = 0; this.speedAlong = 2; }
  /** Put the beaver somewhere, standing. */
  place(x: number, y: number, z: number, yaw: number): void {
    this.pitch = 0; this.diving = false; this.springs = false; this.flopping = 0;
    this.jumpBuffer = this.edgeGrace = 0; this.jumpHeld = this.jumping = false;
    this.at.set(x, y, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.state = 'free'; this.grounded = true; this.swimming = false; this.flail = false; this.seek = null; this.speedAlong = 0;
  }
  climbOnto(s: Stump | null): void { this.seek = s; }

  step(dt: number, axis: { x: number; y: number }, camYaw: number, ground: Ground): void {
    if (this.holding !== null) this.holding += dt;
    for (const k of ['slapping', 'flopping', 'dizzy', 'shaking'] as const) this[k] = Math.max(0, this[k] - dt);
    this.wet = Math.max(0, this.wet - dt / (this.shaking > 0 ? 2 : 34));
    if (this.state === 'ride') { this.stepRide(dt, axis); return; }
    if (this.state !== 'free') { this.speedAlong = 0; this.turn = 0; return; }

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
    if (rooted && !this.swimming) push = 0;
    const top = this.swimming ? SWIM : this.carrying ? CARRY : RUN;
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
      this.vel.x = Math.sin(this.yaw) * this.speedAlong; this.vel.z = Math.cos(this.yaw) * this.speedAlong;
    }

    const { walk } = ground;
    let x = this.at.x + this.vel.x * dt, z = this.at.z + this.vel.z * dt;
    [x, z] = walk.slide(x, z, this.at.y);
    const step = this.swimming ? 1.35 : 0.55;
    // A ledge at chest height is a wall unless you swim up to it, when it is a bank to climb.
    if (!this.swimming && walk.ledge(x, z, this.at.y, step)) {
      if (!walk.ledge(x, this.at.z, this.at.y, step)) z = this.at.z; else if (!walk.ledge(this.at.x, z, this.at.y, step)) x = this.at.x; else { x = this.at.x; z = this.at.z; }
    }
    if (ground.inside(x, z)) { this.at.x = x; this.at.z = z; }

    const surface = ground.water(this.at.x, this.at.z), floor = walk.floor(this.at.x, this.at.z, this.at.y, step);
    if (this.swimming) this.swimStep(dt, surface, floor.y, walk);
    else if (this.grounded) {
      if (floor.y < this.at.y - 0.45) { this.vel.y = 0; this.leave(); }
      else {
        this.at.y += (floor.y - this.at.y) * (1 - Math.exp(-22 * dt));
        if (surface !== null && this.at.y < surface - FLOAT - 0.02) this.enterWater(0);
      }
    } else {
      this.vel.y -= GRAVITY * ground.gravity * dt;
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
    if (this.inAir) return this.flopping > 0 ? 'flop' : this.flail ? 'flail' : 'air';
    if (this.slapping > 0) return 'slap';
    if (this.dizzy > 0) return 'dizzy';
    if (this.holding !== null && this.holding > REAR_AFTER) return 'rear';
    if (this.swimming) return this.flopping > 0 ? 'flop' : 'swim';
    if (this.flopping > 0) return 'flop';
    if (this.carrying) return 'carry';
    if (this.sitting) return 'sit';
    if (this.shaking > 0 && push < 0.1) return 'shake';
    return this.speedAlong > 3.6 ? 'run' : this.speedAlong > 0.25 ? 'walk' : 'stand';
  }
}
