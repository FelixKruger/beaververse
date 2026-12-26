import { Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Walk } from '../../shared/walk.ts';
import type { Chew } from '../play/chew.ts';

export interface Around { walk: Walk; water(x: number, z: number): number | null; /** Something lies here already. */ taken?: Vector3 }

/** Your log, lying where you put it down. There is one at most, and only you see it: it is not in the pond yet. */
export class PutDown {
  log: Chew | null = null;
  private where: string | null = null;
  private readonly at = new Vector3();

  /** In front of your feet if there is room for it, otherwise right where you are. */
  lay(log: Chew, scene: Object3D, body: Vector3, yaw: number, around: Around, where: string | null): void {
    this.clear();
    const y = body.y;
    let [x, z] = around.walk.slide(body.x + Math.sin(yaw) * 0.85, body.z + Math.cos(yaw) * 0.85, y, 0.5);
    const { taken } = around, gap = taken ? Math.hypot(x - taken.x, z - taken.z) : 9;
    if (taken && gap < 1.35) { const k = 1.35 / Math.max(gap, 0.01); x = taken.x + (x - taken.x) * k; z = taken.z + (z - taken.z) * k; }
    const floor = around.walk.floor(x, z, y).y, wet = (around.water(x, z) ?? -99) > floor, level = Math.abs(floor - y) < 0.6 || (wet && Math.abs(around.water(x, z)! - y) < 1.6);
    this.at.set(level ? x : body.x, y, level ? z : body.z);
    this.log = log; this.where = where;
    log.group.position.copy(this.at); log.group.rotation.set(0, yaw, 0);
    scene.add(log.group);
    this.tick(around, where);
  }
  /** It rests on the ground, or floats and goes up and down with the water. */
  tick(around: Around, where: string | null): void {
    if (!this.log) return;
    const here = this.log.group.visible = where === this.where;
    if (!here) return;
    const { at } = this, floor = around.walk.floor(at.x, at.z, at.y).y, water = around.water(at.x, at.z);
    this.log.group.position.y = water !== null && water > floor ? water + 0.04 : floor + 0.2;
  }
  /** Where it is, if it is on the same shore as you. */
  near(where: string | null): Vector3 | null { return this.log && where === this.where ? this.log.group.position : null; }
  take(): Chew | null {
    const { log } = this;
    this.log = null;
    if (log) { log.group.removeFromParent(); log.group.position.set(0, 0, 0); log.group.rotation.set(0, 0, 0); log.group.visible = true; }
    return log;
  }
  clear(): void { this.take()?.dispose(); }
}
