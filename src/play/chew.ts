import { Group, Vector3 } from 'three';
import type { Ears } from '../contract.ts';
import { bite, humOf, plainLog } from '../../shared/log.ts';
import type { LogShape } from '../../shared/log.ts';
import { LogMesh, LOG } from './log-mesh.ts';
import type { Shot } from './eye.ts';

/** Turning a log with your teeth. Rub it: the wood goes, and the hum bends as it goes. */
export class Chew {
  readonly group = new Group();
  log: LogShape;
  bites = 0;
  /** For the beaver: how hard it is working, 0 to 1. */
  effort = 0;
  private readonly wood: LogMesh;
  private spin = 0;
  private quiet = 0;
  private rubbing = false;
  private last: { x: number; y: number } | null = null;
  private readonly ears: Ears;
  private readonly chips: (at: Vector3) => void;

  constructor(wood: number, ears: Ears, chips: (at: Vector3) => void) {
    this.log = plainLog(wood);
    this.wood = new LogMesh(this.log);
    this.group.add(this.wood.mesh);
    this.ears = ears; this.chips = chips;
  }

  down(x: number, y: number): void { this.rubbing = true; this.last = { x, y }; }
  up(): void { this.rubbing = false; this.last = null; }
  /** `place` is 0 to 1 along the log, `far` how many pixels the rub moved. */
  rub(place: number, far: number): void {
    if (!this.rubbing || place < -0.08 || place > 1.08) return;
    const p = Math.min(1, Math.max(0, place)), depth = Math.min(5.5, far * 0.09);
    if (depth < 0.15) return;
    this.log = bite(this.log, p, depth);
    this.wood.shape(this.log);
    this.bites++; this.effort = 1; this.quiet = 0;
    this.spin += depth * 0.09;
    this.ears.chew(humOf(this.log.cut), depth / 5.5);
    if (this.bites % 2 === 0) this.chips(this.wood.mesh.localToWorld(new Vector3((p - 0.5) * LOG.long, 0.12, 0.16)));
  }
  get held(): boolean { return this.rubbing; }
  get lastPoint(): { x: number; y: number } | null { return this.last; }
  set lastPoint(p: { x: number; y: number } | null) { this.last = p; }

  update(dt: number): void {
    this.quiet += dt;
    this.effort *= Math.exp(-5 * dt);
    this.wood.mesh.rotation.x += (this.spin - this.wood.mesh.rotation.x) * (1 - Math.exp(-14 * dt));
  }
  /** From in front, so you see teeth, paws and wood together. */
  shot(body: Vector3, yaw: number, tall: boolean): Shot {
    const f = new Vector3(Math.sin(yaw), 0, Math.cos(yaw)), r = new Vector3(f.z, 0, -f.x), back = tall ? 2.35 : 1.75;
    return { at: body.clone().addScaledVector(f, back).addScaledVector(r, 0.34).add(new Vector3(0, 1.02, 0)), to: body.clone().addScaledVector(f, 0.2).add(new Vector3(0, tall ? 0.5 : 0.62, 0)), hold: 5 };
  }
  dispose(): void { this.group.removeFromParent(); this.wood.dispose(); }
}
