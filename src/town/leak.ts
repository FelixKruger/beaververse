// What One Leak Too Many looks like. The room says which holes are open and what is in them; this draws it, and a handful of things that happen once.
import { Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { rng, smoothstep } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import { tier } from '../engine/quality.ts';
import type { V3 } from '../engine/sdf.ts';
import { U } from '../engine/uniforms.ts';
import { HATS } from '../play/hats.ts';
import { buildThing } from '../make/build.ts';
import { HOLES, LAMPS } from '../../shared/leak.ts';
import type { Hole, How, Place } from '../../shared/leak.ts';
import type { LeakNews } from '../../shared/leak-room.ts';
import { groundHeight } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import { HAT_SHAPES } from '../../shared/hat-shapes.ts';

import { depthAt, Flood } from './leak-flood.ts';
import { bung, halos, lampPaper, mouth, plank, plugWithRope } from './leak-props.ts';
import { FALL, fallTime, LeakWater } from './leak-water.ts';
import type { Jet } from './leak-water.ts';

const LOW = tier === 'low', MOST = 40, RIMS = 32, BUNGS = 64, X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0);
const GIRTH = [0.8, 1, 1.22] as const;
/** Seconds: how long a shot blows, and how long the water needs to run dry. */
const BLAST = 1.15, DRY = 2.6;
export const waterWay = (p: Place, lift = 0): V3 => { const up = Math.min(1.5, p.pitch + lift), c = Math.cos(up); return [Math.sin(p.yaw) * c, Math.sin(up), Math.cos(p.yaw) * c]; };
export const turnOf = (yaw: number, pitch: number): Quaternion => new Quaternion().setFromAxisAngle(Y, yaw).multiply(new Quaternion().setFromAxisAngle(X, -pitch));

interface Shown { p: Place; k?: How; by?: string; born: number; gone: number; press: number; size: number; jet: Jet; shot: number; choke: boolean; idle: boolean }
interface Bit { at: Vector3; v: Vector3; turn: Quaternion; spin: Vector3; size: number; left: number; bounced: number }

export class LeakScene {
  readonly group = new Group();
  readonly water = new LeakWater(MOST);
  /** Holes on show, including those that are just running dry. */
  readonly shown = new Map<number, Shown>();
  private readonly mouths = new InstancedMesh(mouth(), paint({}, true), MOST);
  private readonly bungs = new InstancedMesh(bung(), paint({ local: true }, true), BUNGS);
  private readonly bits: Bit[] = [];
  private readonly lamps = new InstancedMesh(lampPaper(), paint({}, true), LAMPS.length);
  private readonly halos = halos(LAMPS.length + RIMS * 8);
  private readonly glow: number[] = LAMPS.map(() => 0);
  private lit = new Map<number, { lit: number; done: boolean }>();
  private readonly flash = new Map<number, number>();
  private readonly plug = plugWithRope();
  private out = 0;
  private plank: { group: Group; key: string } | null = null;
  private flood: Flood | null = null;
  private news: LeakNews | null = null;
  private readonly hats = new Map<number, { group: Group; dispose(): void }>();
  private readonly roll = rng(613);
  private readonly m = new Matrix4(); private readonly q = new Quaternion(); private readonly s = new Vector3(); private readonly v = new Vector3(); private readonly tint = new Color();
  /** Which hat somebody wears, so that the right one ends up on the hole. */
  hatOf: (by: string) => string | null = () => null;
  /** What the plank says, a line each. Set by whoever keeps the words. */
  words: (left: NonNullable<LeakNews['left']>) => string[] = (left) => left.names;

  constructor() {
    this.group.name = 'leak';
    LAMPS.forEach((_, i) => this.lamps.setColorAt(i, this.tint.setRGB(0.42, 0.36, 0.4)));
    for (const mesh of [this.mouths, this.bungs, this.lamps]) { mesh.frustumCulled = false; mesh.visible = false; mesh.castShadow = !LOW && mesh !== this.lamps; mesh.receiveShadow = true; mesh.instanceMatrix.setUsage(DynamicDrawUsage); }
    this.group.add(this.plug, this.mouths, this.bungs, this.lamps, this.halos, ...this.water.meshes);
  }
  get unmirrored(): Mesh[] { return [...this.water.meshes, this.halos]; }
  /** Everything it may ever show, visible for once, so that no shader is built in the middle of the fun. */
  warm(on: boolean): void { for (const m of [this.mouths, this.bungs, this.lamps, this.halos, ...this.water.meshes]) m.visible = on; }

  /** The water for the square is made ahead too, but stays out of the town until it is needed. */
  private spare: Flood | null = null;
  brew(): Flood { return (this.spare ??= new Flood()); }

  // ---- what the room says

  /** `now` is the town's clock. Water that was already running when somebody arrives has been running for a while. */
  show(m: LeakNews, now: number): void {
    const first = this.news === null, time = U.uTime.value, want = new Map<number, { h: Hole; idle: boolean }>();
    this.news = m;
    if (m.on) for (const h of m.on.holes) want.set(h.p, { h, idle: false }); else if (m.left) want.set(m.left.p, { h: { p: m.left.p }, idle: true });
    for (const [p, { h, idle }] of want) {
      let s = this.shown.get(p);
      if (!s || s.gone < Infinity) this.shown.set(p, (s = this.fresh(p, first ? time - 9 : time)));
      if (h.k) s.k = h.k; else delete s.k;
      if (h.by) s.by = h.by; else delete s.by;
      s.idle = idle;
    }
    for (const [p, s] of this.shown) if (!want.has(p) && s.gone === Infinity) { s.gone = time; delete s.k; }
    this.lit = new Map(m.on?.stretches.map((s) => [s.id, { lit: s.lit, done: s.done !== undefined }]) ?? []);
    this.setHats(m); this.setPlank(m);
    const wet = m.flood > now;
    if (wet && !this.flood) { this.flood = this.spare ?? new Flood(); this.group.add(this.flood.group); if (first) this.flood.rise = 1; }
    if (this.flood) this.flood.on = wet;
  }
  private fresh(id: number, born: number): Shown {
    const p = HOLES[id]!;
    return { p, born, gone: Infinity, press: 0.2, size: 0, shot: -9, choke: false, idle: false, jet: { from: p.at, dir: waterWay(p), speed: 5, wide: 0.27, torn: 0.2, long: 0.6, ground: p.stand[1], held: 0, born, gone: 1e9, seed: (id * 0.618) % 1, pool: p.stretch === 2 ? 0.42 : 1 } };
  }
  private setHats(m: LeakNews): void {
    const want = new Map(m.on?.holes.filter((h) => h.k === 'hat').map((h) => [h.p, h.by ?? '']) ?? []);
    for (const [p, view] of this.hats) if (!want.has(p)) { view.group.removeFromParent(); view.dispose(); this.hats.delete(p); }
    for (const [p, by] of want) if (!this.hats.has(p) && this.hats.size < 4) {
      const hat = HATS.find((h) => h.id === this.hatOf(by)) ?? HATS[1];
      const view = buildThing(HAT_SHAPES[hat.id]!), at = HOLES[p]!, d = waterWay(at);
      view.group.position.set(at.at[0] + d[0] * 0.05, at.at[1] + d[1] * 0.05, at.at[2] + d[2] * 0.05); view.group.quaternion.copy(turnOf(at.yaw, at.pitch)).multiply(new Quaternion().setFromAxisAngle(X, Math.PI / 2)); view.group.scale.setScalar(1.3);
      this.group.add(view.group); this.hats.set(p, view);
    }
  }
  private setPlank(m: LeakNews): void {
    const left = m.on ? null : m.left, key = left ? JSON.stringify(left) : '';
    if ((this.plank?.key ?? '') === key) return;
    this.plank?.group.removeFromParent(); this.plank = null;
    if (left) { const group = plank(HOLES[left.p]!, this.words(left)); this.group.add(group); this.plank = { group, key }; }
  }

  // ---- things that happen once

  /** A cork comes out of the dam like a cork. */
  pop(p: number): void { const h = HOLES[p]!, d = waterWay(h, 0.5), k = 6 + 5 * this.roll(); this.toss(h.at, [d[0] * k, d[1] * k + 1.5, d[2] * k], 0.62 * GIRTH[h.size]); }
  /** The wrong log comes straight back. */
  wrong(p: number): void { const h = HOLES[p]!, d = waterWay(h, 0.75); this.toss(h.at, [d[0] * 9, d[1] * 9, d[2] * 9], 1.05); }
  private toss(at: P3, v: V3, size: number): void {
    if (this.bits.length > 20) this.bits.shift();
    this.bits.push({ at: new Vector3(...at), v: new Vector3(...v), turn: new Quaternion().setFromAxisAngle(Y, this.roll() * 6), spin: new Vector3(this.roll() - 0.5, this.roll() * 0.4, this.roll() - 0.5).normalize(), size, left: 5, bounced: 0 });
  }
  chord(stretch: number): void { this.flash.set(stretch, 1); }
  windUp(p: number): void { const s = this.shown.get(p); if (s) s.choke = true; }
  shoot(p: number): void { const s = this.shown.get(p); if (s) { s.shot = U.uTime.value; s.choke = false; } }
  /** How hard it blows, 0 to 1, for the sound. */
  press(p: number): number { return this.shown.get(p)?.press ?? 0; }

  // ---- every frame

  tick(dt: number): void {
    const time = U.uTime.value, on = this.news?.on ?? null, jets: Jet[] = [], share = new Map<number, number>();
    let n = 0, b = 0;
    if (on) for (const s of on.stretches) { const all = on.holes.filter((h) => HOLES[h.p]!.stretch === s.id); share.set(s.id, all.length < 2 ? 0 : all.filter((h) => h.k && h.k !== 'plonk').length / (all.length - 1)); }
    for (const [id, s] of this.shown) {
      if (s.gone < Infinity && time - s.gone > DRY) { this.shown.delete(id); continue; }
      const { p, jet: j } = s, held = s.k === 'sit' || s.k === 'plonk', shut = s.k === 'log' || s.k === 'hat', age = time - s.born, g = GIRTH[p.size], d = waterWay(p), wild = s.idle ? 0 : 1;
      // Stop one, and the others blow harder.
      s.press += ((s.idle ? 0.12 : 0.22 + 0.72 * Math.min(1, share.get(p.stretch) ?? 0)) - s.press) * (1 - Math.exp(-2.2 * dt));
      // Out of the wall with a knock, and back into it when it is over.
      const goal = s.gone < Infinity ? 0 : 1; s.size += (goal - s.size) * (1 - Math.exp(-(goal ? 13 : 5) * dt));
      const knock = age < 0.9 ? Math.exp(-age * 6) * Math.sin(age * 38) * 0.16 : 0, shiver = Math.sin(time * 71 + id) * 0.008 * (s.press + (s.choke ? 2.5 : 0)) * wild, since = time - s.shot, kick = since < 0.5 ? -0.25 * Math.exp(-since * 8) : 0, push = (-1 + s.size + knock * 0.4 + kick) * 0.9;
      this.m.compose(this.v.set(p.at[0] + d[0] * push + shiver, p.at[1] + d[1] * push + shiver, p.at[2] + d[2] * push), turnOf(p.yaw, p.pitch), this.s.set(g * (1 + knock), g * (1 + knock), 1));
      if (n < MOST) this.mouths.setMatrixAt(n++, this.m);
      if (s.k === 'log') { this.m.compose(this.v.set(p.at[0] - d[0] * 0.12 + shiver, p.at[1] - d[1] * 0.12, p.at[2] - d[2] * 0.12 + shiver), turnOf(p.yaw + 0.05, p.pitch + 0.03), this.s.setScalar(g * 0.96)); this.bungs.setMatrixAt(b++, this.m); }
      const blast = since < BLAST ? 1 - smoothstep(0.75, BLAST, since) : 0, cough = s.choke ? 0.2 + 0.25 * Math.abs(Math.sin(time * 15)) : 1;
      j.dir = waterWay(p, blast * 0.5); j.held = held ? 1 : 0;
      j.speed = (p.pitch > 1 ? 3.4 + 3.6 * s.press : 4.4 + 5 * s.press) * cough + blast * 13;
      j.wide = g * (0.24 + 0.07 * s.press) * (s.choke ? 0.5 : 1) + blast * 0.34; j.torn = Math.min(1, s.press * (s.idle ? 1 : 0.85) + blast);
      j.long = fallTime(j.dir[1] * j.speed, p.at[1] - p.stand[1]);
      j.from = [p.at[0] + d[0] * 0.03, p.at[1] + d[1] * 0.03, p.at[2] + d[2] * 0.03];
      if (shut) j.gone = Math.min(j.gone, time); else if (s.gone < Infinity) j.gone = Math.min(j.gone, s.gone); else if (j.gone < 1e9) { j.gone = 1e9; j.born = time; }
      if (time - j.gone < DRY) jets.push(j);
    }
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const c = this.bits[i]!;
      c.left -= dt; c.v.y -= FALL * dt; c.at.addScaledVector(c.v, dt);
      const floor = groundHeight(c.at.x, c.at.z) + 0.16;
      if (c.at.y < floor && c.v.y < 0) { c.at.y = floor; c.v.multiplyScalar(0.55); c.v.y = c.bounced++ < 2 ? -c.v.y * 0.7 : 0; if (c.bounced > 2) c.v.multiplyScalar(0.4); }
      c.turn.premultiply(this.q.setFromAxisAngle(c.spin, Math.min(14, c.v.length() * 1.5) * dt));
      if (c.left <= 0) { this.bits.splice(i, 1); continue; }
      this.m.compose(c.at, c.turn, this.s.setScalar(c.size * Math.min(1, c.left * 2))); if (b < BUNGS) this.bungs.setMatrixAt(b++, this.m);
    }
    for (const [mesh, count] of [[this.mouths, n], [this.bungs, b]] as const) { mesh.count = count; mesh.visible = count > 0; mesh.instanceMatrix.needsUpdate = count > 0; }
    this.water.set(jets);
    this.tickLamps(dt, !!on);
    // The plug pops out when it starts, hangs on its rope, and goes home when it is over.
    this.out += ((on ? 1 : 0) - this.out) * (1 - Math.exp(-(on ? 9 : 3) * dt));
    const plug = this.plug.children[0]!, o = this.out;
    plug.position.set(-1.35 * o, -0.5 * o * o, 0.95 * o); plug.rotation.set(0.12 * o, -0.95 * o, 1.2 * o);
    this.flood?.tick(dt);
    if (this.flood && !this.flood.on && this.flood.rise < 0.01) { this.flood.dispose(); this.flood = null; }
  }
  private tickLamps(dt: number, on: boolean): void {
    const time = U.uTime.value, at = this.halos.geometry.getAttribute('aOn') as InstancedBufferAttribute, { tint } = this;
    let any = on;
    for (const [s, f] of this.flash) { const next = f - dt * 0.16; if (next <= 0) this.flash.delete(s); else { this.flash.set(s, next); any = true; } }
    this.lamps.visible = this.halos.visible = any;
    if (!any) return;
    // Round the rim of every hole of a stretch the same count, so whoever sits on one can see it too.
    const where = this.halos.geometry.getAttribute('aAt') as InstancedBufferAttribute;
    let k = LAMPS.length;
    for (const s of this.shown.values()) {
      if (k + 8 > LAMPS.length + RIMS * 8) break;
      const l = this.lit.get(s.p.stretch), f = this.flash.get(s.p.stretch) ?? 0;
      if (s.idle || s.size < 0.5 || (!l && !f)) continue;
      const g = GIRTH[s.p.size] * 0.5, d = waterWay(s.p), sx = Math.cos(s.p.yaw), sz = -Math.sin(s.p.yaw), ux = d[1] * sz - d[2] * 0, uy = d[2] * sx - d[0] * sz, uz = -d[1] * sx;
      for (let i = 0; i < 8; i++, k++) {
        const a = Math.PI / 2 - (i / 8) * Math.PI * 2, c = Math.cos(a) * g, q = Math.sin(a) * g;
        where.setXYZW(k, s.p.at[0] + sx * c + ux * q + d[0] * 0.09, s.p.at[1] + uy * q + d[1] * 0.09, s.p.at[2] + sz * c + uz * q + d[2] * 0.09, 0.34);
        at.setX(k, f ? 0.8 + 0.6 * f : l && !l.done && i < l.lit ? 1 : 0.1);
      }
    }
    (this.halos.geometry as InstancedBufferGeometry).instanceCount = k; where.needsUpdate = true;
    for (let i = 0; i < LAMPS.length; i++) {
      const s = Math.floor(i / 8), l = this.lit.get(s), flash = this.flash.get(s) ?? 0, want = flash ? 0.7 + 0.5 * flash + 0.25 * Math.sin(time * 9 - (i % 8) * 0.8) : l && !l.done && i % 8 < l.lit ? 1 : 0;
      const g = (this.glow[i]! += (want - this.glow[i]!) * (1 - Math.exp(-(want > this.glow[i]! ? 16 : 5) * dt)));
      at.setX(i, g); this.lamps.setColorAt(i, tint.setRGB(0.42 + 2.2 * g, 0.36 + 1.5 * g, 0.40 + 0.6 * g));
      this.m.compose(this.v.set(...LAMPS[i]!), this.q.setFromAxisAngle(X, Math.sin(time * 1.3 + i) * 0.06), this.s.setScalar(l || flash ? 1.15 : 0.001)); this.lamps.setMatrixAt(i, this.m);
    }
    at.needsUpdate = this.lamps.instanceMatrix.needsUpdate = true;
    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
  }

  /** How far the water on the square has risen, 0 to 1. */
  get wet(): number { return this.flood?.rise ?? 0; }
  /** How deep it stands here, in metres. */
  deep(x: number, z: number): number { return this.flood ? depthAt(x, z) : -1; }
  /** Rings in the water on the square, where somebody walks. */
  ring(x: number, z: number): void { this.flood?.ring(x, z); }
}
