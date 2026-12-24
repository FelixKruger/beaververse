import { PerspectiveCamera, Vector3 } from 'three';
import type { Walk } from '../engine/walk.ts';

export interface Shot {
  at: Vector3;
  to: Vector3;
  /** How firmly the camera holds this framing. 3 floats, 12 is bolted on. */
  hold: number;
  /** Added to the lens. */
  wide?: number;
  /** Tips the horizon, in radians. Left out by the calm camera. */
  roll?: number;
  /** The player's own view. Everything else is a picture the game has framed. */
  own?: true;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** One camera that glides between framings and never cuts unless told to. */
export class Eye {
  yaw = Math.PI;
  pitch = 0.2;
  reach = 4.7;
  /** Rides and throws shake the lens a little. */
  jolt = 0;
  steady = false;
  private readonly at = new Vector3();
  private readonly to = new Vector3();
  private wide = 0;
  private roll = 0;
  private fresh = true;
  private readonly camera: PerspectiveCamera;
  constructor(camera: PerspectiveCamera) { this.camera = camera; }

  cut(): void { this.fresh = true; }
  /** Whatever is looked at has moved by this much, and the picture goes with it. */
  carry(by: Vector3): void { this.at.add(by); this.to.add(by); }
  /** Where forward is on the screen right now. While the game frames the picture, the keys go by this, so that forward is always where you look. */
  heading = Math.PI;

  /** Turn by hand. */
  turn(dx: number, dy: number, zoom: number): void {
    this.yaw = wrap(this.yaw - dx * 0.0052);
    this.pitch = Math.min(1.25, Math.max(-0.42, this.pitch + dy * 0.0042));
    this.reach = Math.min(11, Math.max(2.2, this.reach + zoom));
  }
  /** Ease round behind a heading. */
  settle(yaw: number, dt: number, rate: number, pitch = 0.2): void {
    this.yaw = wrap(this.yaw + wrap(yaw - this.yaw) * (1 - Math.exp(-rate * dt)));
    this.pitch += (pitch - this.pitch) * (1 - Math.exp(-rate * 0.6 * dt));
  }

  /** Over the shoulder, pulled in when something is in the way. */
  follow(body: Vector3, walk: Walk, tall = 1.15): Shot {
    const to = new Vector3(body.x, body.y + tall * 1.02, body.z), phone = this.camera.aspect < 0.8 ? 1.28 : 1;
    const dir = new Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    let reach = this.reach * phone;
    for (let i = 1; i <= 8; i++) {
      const d = (reach * i) / 8, x = to.x + dir.x * d, z = to.z + dir.z * d, y = to.y + dir.y * d;
      const [sx, sz] = walk.slide(x, z, y - 0.2, 0.24, 0.4);
      if (Math.abs(sx - x) + Math.abs(sz - z) > 0.02) { reach = Math.max(1.3, d - reach / 8); break; }
    }
    const at = to.clone().addScaledVector(dir, reach);
    return { at: this.over(at, to, walk, body.y), to, hold: 9, own: true };
  }
  /** Behind somebody fast: further back and wider the faster it goes, looking where it is going. `fall` is how steeply down that is. */
  chase(body: Vector3, walk: Walk, o: { back: number; pitch: number; tall: number; ahead: number; hold: number; wide: number; roll?: number }): Shot {
    const phone = this.camera.aspect < 0.8 ? 1.22 : 1, back = o.back * phone * (this.reach / 4.7), sx = Math.sin(this.yaw), sz = Math.cos(this.yaw);
    const to = new Vector3(body.x + sx * o.ahead, body.y + o.tall, body.z + sz * o.ahead), at = new Vector3(body.x - sx * Math.cos(o.pitch) * back, body.y + o.tall + Math.sin(o.pitch) * back, body.z - sz * Math.cos(o.pitch) * back);
    to.y -= Math.max(0, Math.tan(o.pitch) - 0.12) * o.ahead * 0.8;
    return { at: this.over(at, new Vector3(body.x, body.y + o.tall, body.z), walk, body.y), to, hold: o.hold, wide: o.wide, roll: o.roll, own: true };
  }
  /** Never inside a hill, and never behind one. */
  private over(at: Vector3, to: Vector3, walk: Walk, feet: number): Vector3 {
    at.y = Math.max(at.y, walk.floor(at.x, at.z, feet + 0.6, 1.2).y + 0.45);
    for (let i = 1; i <= 6; i++) {
      const t = i / 6, need = walk.hill(to.x + (at.x - to.x) * t, to.z + (at.z - to.z) * t) + 0.4;
      if (to.y + (at.y - to.y) * t < need) at.y = Math.min(to.y + 9, to.y + (need - to.y) / t);
    }
    return at;
  }

  update(dt: number, shot: Shot, time: number): void {
    const k = this.fresh ? 1 : 1 - Math.exp(-shot.hold * dt);
    this.fresh = false;
    this.at.lerp(shot.at, k);
    this.to.lerp(shot.to, Math.min(1, k * 1.25));
    this.wide += ((shot.wide ?? 0) - this.wide) * (1 - Math.exp(-5 * dt));
    this.roll += ((this.steady ? 0 : shot.roll ?? 0) - this.roll) * (1 - Math.exp(-4.5 * dt));
    const c = this.camera, shake = this.steady ? 0 : this.jolt;
    c.position.set(this.at.x + Math.sin(time * 47) * 0.045 * shake, this.at.y + Math.sin(time * 39 + 1) * 0.055 * shake, this.at.z + Math.sin(time * 43 + 2) * 0.045 * shake);
    c.lookAt(this.to);
    if (Math.abs(this.roll) > 0.001) c.rotateZ(this.roll);
    this.heading = shot.own ? this.yaw : Math.atan2(this.to.x - this.at.x, this.to.z - this.at.z);
    this.jolt *= Math.exp(-3.4 * dt);
    const fov = (c.aspect < 1 ? 66 : 52) + this.wide * (this.steady ? 0.3 : 1);
    if (Math.abs(fov - c.fov) > 0.02) { c.fov = fov; c.updateProjectionMatrix(); }
  }
}
