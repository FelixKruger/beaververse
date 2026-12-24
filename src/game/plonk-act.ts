// Old Plonk's one job: to be thrown into the bell, land badly, and drift home for more.
import { Vector3 } from 'three';
import { BELL } from '../../shared/plan.ts';
import { GRAVITY, launchSpeed, POND, stumpAt } from '../../shared/pond.ts';
import type { makePlonk } from '../play/plonk.ts';

const [HX, HZ] = stumpAt('B'), HOME = new Vector3(HX, POND.water + 0.25, HZ);

export class PlonkAct {
  readonly at = HOME.clone();
  /** 'up' while airborne, 'bob' floating face down, 'home' standing on his stump, 'aside' when a real person has his place. */
  state: 'home' | 'up' | 'bob' | 'aside' = 'home';
  /** How many times each hat has been thrown, for its tag. */
  throws = 0;
  private readonly vel = new Vector3();
  private spin = 0;
  private wait = 0;
  private rung = false;
  judging = false;
  /** Stuck in the dam, or on his way there or back. Then src/game/leak.ts has him. */
  elsewhere = false;
  private body: ReturnType<typeof makePlonk> | null = null;
  private readonly on: { bell(strength: number): void; splash(at: Vector3, size: number): void; hat(from: Vector3): void };
  constructor(on: PlonkAct['on']) { this.on = on; }
  attach(body: ReturnType<typeof makePlonk>): void { this.body = body; }

  fly(height: number, id: number): void {
    if (this.state !== 'home') return;
    this.state = 'up'; this.rung = false; this.throws++;
    this.vel.set(((id * 7919) % 100) / 250 - 0.2, launchSpeed(height), -0.95);
    this.spin = 1.6 + ((id * 31) % 10) / 6;
    if (height > 4) this.on.hat(this.at.clone().add(new Vector3(0, 1.2, 0)));
  }

  /** Back in the pond, wherever he came down. He floats home from there. */
  land(at: Vector3): void { this.at.set(at.x, POND.water - 0.12, at.z); this.state = 'bob'; this.wait = 1.5; this.body?.group.rotation.set(0, 0, 0); }

  update(dt: number, taken: boolean): void {
    const { at, vel } = this;
    if (this.elsewhere) { this.state = 'aside'; return; }
    if (this.state === 'up') {
      vel.y -= GRAVITY * dt;
      at.addScaledVector(vel, dt);
      if (!this.rung && vel.y > -1 && at.y + 1.1 > BELL.lip && Math.abs(at.z - BELL.z) < 1.1) { this.rung = true; this.on.bell(Math.min(1, 0.45 + Math.abs(vel.y) * 0.08)); vel.y = Math.min(vel.y, -1.5); vel.z *= -0.5; }
      // The flop wave still throws him. On duty he has to stick the landing.
      if (this.judging && !taken && vel.y < 0 && at.y < HOME.y) {
        this.state = 'home'; at.copy(HOME); this.on.splash(at, 0.48);
      } else if (vel.y < 0 && at.y < POND.water - 0.1) { this.state = 'bob'; this.wait = 1.5; at.y = POND.water - 0.12; this.on.splash(at, 0.9); }
    } else if (this.state === 'bob' || this.state === 'aside') {
      this.wait -= dt;
      // If a beaver took his peg, the wooden judge can still float in front of it.
      const goal = !taken ? HOME : this.judging ? new Vector3(HX, POND.water, HZ + 0.87) : new Vector3(-2.2, POND.water - 0.15, HZ + 1.6);
      const d = new Vector3().subVectors(goal, at).setY(0);
      if (this.wait <= 0) at.addScaledVector(d.normalize(), Math.min(d.length() || 0, (this.judging ? 1.9 : 0.8) * dt));
      at.y = POND.water - 0.12 + Math.sin(performance.now() * 0.002) * 0.03;
      this.state = taken ? 'aside' : 'bob';
      if (!taken && this.wait <= 0 && Math.hypot(at.x - HX, at.z - HZ) < 0.08) { this.state = 'home'; at.copy(HOME); }
    } else if (taken) { this.state = 'aside'; this.wait = 0; }
    if (!this.body) return;
    const g = this.body.group;
    g.position.copy(at);
    g.rotation.y = 0;
    this.body.update(dt, { flying: this.state === 'up', spin: this.state === 'up' ? this.spin : 0, judging: this.judging, bob: this.judging || this.state === 'home' || this.state === 'up' ? 0 : 1 });
  }
}
