// The Long Log. A log waits at the top of Red Creek. You ride it down the creek and the river, through the old lake, and into the hole in the Old Dam,
// where it stays for good with your name on it. When all of them are in, the lake comes back.
import { CanvasTexture, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import type { Interest } from '../game/interest.ts';
import type { Shot } from '../play/eye.ts';
import type { GripLook } from '../ui/grip.ts';
import type { Meter } from '../ui/banner.ts';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { cut, dark, rope, ring, stone, wood } from '../wilds/patches/joinery.ts';
import type { Act } from './acts.ts';
import type { QuestPlay } from './play.ts';
import type { Stand } from './scenery.ts';
import { LOG_WORDS as W } from './words.ts';
import { hopLog, LOG_END, LOG_TOP, newRide, rideStep, runAt, RUN_LENGTH, STONES } from '../../shared/long-log.ts';
import type { LogRide } from '../../shared/long-log.ts';
import { DAM_LOGS } from '../../shared/quest-room.ts';
import { here } from '../../shared/quest.ts';
import type { Quest } from '../../shared/quest.ts';
import { CREEK } from '../../shared/far-solids.ts';
import { groundHeight } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';

const BANK: P3 = (() => { const [x, , z] = CREEK.points.at(-1)!, a = CREEK.points.at(-2)!, l = Math.hypot(x - a[0], z - a[2]) || 1, u = x + ((x - a[0]) / l) * 3 - ((z - a[2]) / l) * 3, v = z + ((z - a[2]) / l) * 3 + ((x - a[0]) / l) * 3; return [u, groundHeight(u, v), v]; })();
const DAM_BOARD: P3 = (() => { const a = here('dam-gap/start'); return [a[0] - 1.5, a[1], a[2] - 2.4]; })();

function log(): Kit { const k = new Kit(91); k.log([0, 0, -1.7], [0, 0, 1.7], 0.36, 0.34, wood, 12); for (const s of [-1.72, 1.71]) k.log([0, 0, s], [0, 0, s + 0.02], 0.34, 0.34, cut, 12); ring(k, 0, 0, 0, 0.01, 0.005, rope); k.log([0.2, 0.2, 0.9], [0.55, 0.55, 1.15], 0.07, 0.03, dark, 6); return k; }

export class LongLog implements Act {
  private readonly p: QuestPlay;
  private ride: LogRide | null = null;
  /** Fallen off, and the log waits here. */
  private waits: number | null = null;
  private readonly logs: InstancedMesh;
  private readonly m = new Matrix4();
  private roll = 0;
  private offAt = -9;
  private boards: { mesh: Mesh; text: string }[] = [];
  constructor(p: QuestPlay) { this.p = p; this.logs = new InstancedMesh(log().build(), paint({ local: true }), 6); this.logs.instanceMatrix.setUsage(DynamicDrawUsage); this.logs.frustumCulled = false; this.logs.name = 'long-logs'; this.logs.visible = false; p.g.town.group.add(this.logs); }
  private get full(): boolean { return this.p.world.dam.length >= DAM_LOGS; }
  private get left(): number { const l = this.p.log.logs, today = Math.floor(this.p.now / 86_400_000); return 3 - (l?.day === today ? l.n : 0); }

  stands(): Stand[] {
    const board = (at: P3, yaw: number): Stand => ({ id: `log-board-${at[2] | 0}`, at, r: 60, build: () => {
      const g = new Group(), k = new Kit(92); for (const s of [-1, 1]) k.log([s * 0.85, -0.5, 0], [s * 0.8, 1.9, 0], 0.09, 0.07, dark, 7); k.board(0, 1.35, 0, 1.95, 1, 0.1, wood); g.add(new Mesh(k.build(), paint({ local: true })));
      const face = new Mesh(new PlaneGeometry(1.8, 0.88), new MeshBasicMaterial({ transparent: true })); face.position.set(0, 1.36, 0.06); g.add(face); this.boards.push({ mesh: face, text: '' }); g.position.set(...at); g.rotation.y = yaw; return g;
    }, tick: () => this.write() });
    const stones: Stand = { id: 'log-stones', at: [150, 0, 300], r: 330, build: () => { const k = new Kit(93); for (const q of STONES) { const p = runAt(q.s, q.side); k.rock(p.x, p.y - 0.25, p.z, 0.82, 0.75, 0.74, { ...stone, moss: 0.7 }, 5); } const mesh = new Mesh(k.build(), paint()); mesh.receiveShadow = true; return mesh; } };
    return [board(BANK, Math.atan2(CREEK.points[0]![0] - BANK[0], CREEK.points[0]![2] - BANK[2])), board(DAM_BOARD, 0.2), stones];
  }
  private write(): void {
    const n = this.p.world.dam.length, text = n >= DAM_LOGS ? W.whole : W.count(n);
    for (const b of this.boards) if (b.text !== text) {
      b.text = text; const c = document.createElement('canvas'); c.width = 512; c.height = 250; const g = c.getContext('2d')!; g.fillStyle = '#e9cf98'; g.fillRect(0, 0, 512, 250); g.fillStyle = '#2a170e'; g.textAlign = 'center'; g.font = '600 66px Georgia, serif'; g.fillText(text, 256, 92, 480); g.font = '400 36px Georgia, serif'; g.fillText(n ? W.last(this.p.world.dam.at(-1)!) : W.first, 256, 150, 480); g.fillStyle = '#b5894e'; g.fillRect(56, 184, 400, 24); g.fillStyle = '#6f3a1c'; g.fillRect(56, 184, (400 * n) / DAM_LOGS, 24);
      const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; const mat = b.mesh.material as MeshBasicMaterial; mat.map?.dispose(); mat.map = map; mat.color.set('#c9b48e'); mat.needsUpdate = true;
    }
  }
  private at(): P3 { if (this.waits === null) return LOG_TOP; const p = runAt(this.waits); return [p.x, p.y, p.z]; }

  interests(): Interest[] {
    const { p } = this, at = this.at(), far = Math.hypot(at[0] - p.me.at.x, at[2] - p.me.at.z), list: Interest[] = [];
    if (this.ride || p.full) return list;
    if (far < 11 && Math.abs(at[1] - p.me.at.y) < 5) { const over = this.waits === null && this.left <= 0 && !this.full; list.push({ id: 'long-log', kind: 'quest', at: new Vector3(at[0], Math.max(at[1], p.me.at.y - 1) + 0.6, at[2]), r: 8.5, weight: 0.4, text: this.waits !== null ? W.again : this.full ? W.askFull : over ? W.enough : W.ask, small: this.waits !== null ? undefined : W.dam(p.world.dam.length), choices: over ? [] : [{ id: 'ride', label: W.on }, { id: 'no', label: W.later, quiet: true }], pick: (c) => (c === 'ride' ? this.begin() : p.g.dismiss()) }); }
    const b = DAM_BOARD; if (Math.hypot(b[0] - p.me.at.x, b[2] - p.me.at.z) < 4 && Math.abs(b[1] - p.me.at.y) < 3) { const names = [...new Set(p.world.dam)].slice(-12); list.push({ id: 'dam-board', kind: 'quest', at: new Vector3(b[0], b[1] + 1, b[2]), r: 3, weight: 0.1, text: this.full ? W.whole : W.count(p.world.dam.length), small: names.length ? W.names(names) : W.where, choices: [], pick: () => {} }); }
    return list;
  }
  private begin(): void {
    const { p } = this, from = this.waits;
    if (from === null) { if (!p.log.done['the-long-log'] && !p.log.on['the-long-log']) p.accept('the-long-log'); p.send({ do: 'log', end: false }); }
    this.ride = newRide(from ?? 0); this.waits = null; p.me.state = 'held'; p.me.sitting = false; p.g.ears.thunk(p.g.p3(p.me.at), 0.8); p.g.ears.voice(p.g.p3(p.me.at), 'effort'); p.g.eye.cut();
    const touch = matchMedia('(pointer: coarse)').matches; if (!p.g.save.done.includes('how-log')) { p.g.done('how-log'); p.g.ui.line(touch ? W.howTouch : W.howKeys, 8); }
  }
  before(dt: number, axis: { x: number; y: number }): void {
    const r = this.ride, { p } = this, { g, me } = p;
    if (!r) return;
    const was = runAt(r.s).steep, wasUp = r.up, said = rideStep(r, dt, Math.abs(axis.x) > 0.12 ? axis.x : 0), q = runAt(r.s, r.side), at: P3 = [q.x, q.y + 0.42 + r.up, q.z];
    me.state = 'held'; me.vel.set(0, 0, 0); me.at.set(...at); me.yaw = q.yaw; me.mode = 'lounge'; this.roll += (r.v * dt) / 0.9;
    if (q.steep > 0.4 && was <= 0.4) { g.ears.voice(at, 'yelp'); g.eye.jolt = 0.6; }
    if (q.steep > 0.4) g.feet.splash({ x: q.x, y: q.y, z: q.z }, 0.35 * Math.min(1, dt * 20));
    if (wasUp > 0 && !r.up) { g.ears.splash(at, 0.4); g.feet.splash({ x: q.x, y: q.y, z: q.z }, 0.5); }
    if (said === 'bump') { g.ears.bonk(at, 9); g.ears.voice(at, 'yelp'); g.eye.jolt = 0.9; g.feet.splash({ x: q.x, y: q.y, z: q.z }, 0.7); }
    if (said === 'off') { this.waits = Math.max(0, r.s - 1); this.off(true); g.ui.line(W.off, 6); }
    if (said === 'end') this.arrive();
  }
  private off(splash: boolean): void { const { g, me } = this.p; this.ride = null; this.offAt = this.p.time; me.state = 'free'; me.place(me.at.x, me.at.y + 0.3, me.at.z, me.yaw); me.hop(splash ? 6 : 9); g.ears.voice(g.p3(me.at), 'yelp'); if (splash) { g.ears.splash(g.p3(me.at), 0.9); g.feet.splash(me.at, 1); } }
  private arrive(): void { const { p } = this, { g } = p, at = g.p3(p.me.at); p.send({ do: 'log', end: true }); this.off(false); g.ears.whomp(at, 1); g.ears.thunk(at, 1); for (const [i, n] of [38, 45, 50, 57, 62].entries()) g.ears.log(n, at, 0.7, 0.3 + i * 0.12); g.eye.jolt = 1.1; p.lookTo(new Vector3(20, -4, 431), 6, 14); }
  jump(): boolean { if (!this.ride) return false; if (hopLog(this.ride)) this.p.g.ears.voice(this.p.g.p3(this.p.me.at), 'effort'); return true; }
  press(): boolean { if (!this.ride) return false; this.waits = this.ride.s; this.off(true); return true; }
  button(): GripLook | null { return this.ride ? { label: W.getOff, icon: 'drop' } : null; }
  mode(): 'lounge' | null { return this.ride ? 'lounge' : null; }
  get busy(): boolean { return !!this.ride; }
  meter(q: Quest): Meter | null { return this.ride && q.id === 'the-long-log' ? { k: 'bar', n: this.ride.s / RUN_LENGTH, of: W.toDam } : null; }
  shot(tall: boolean): Shot | null {
    const r = this.ride; if (!r) return null;
    const q = runAt(r.s, r.side), a = runAt(r.s + 9), f = new Vector3(Math.sin(q.yaw), 0, Math.cos(q.yaw)), drop = Math.min(1, Math.max(0, q.steep)), at = new Vector3(q.x, q.y, q.z).addScaledVector(f, tall ? -7 : -5.8).add(new Vector3(0, 3 + drop * 2.2 + r.up * 0.4, 0));
    at.y = Math.max(at.y, groundHeight(at.x, at.z) + 0.8); this.p.g.eye.yaw = q.yaw;
    return { at, to: new Vector3((q.x + a.x) / 2, q.y + 0.4 - drop * 2, (q.z + a.z) / 2), hold: 6.5, wide: 4 + drop * 10, roll: -r.side * 0.03 };
  }
  tick(_dt: number, time: number): void {
    const { p } = this, q = new Quaternion(), t = new Quaternion(), up = new Vector3(0, 1, 0), x = new Vector3(1, 0, 0), z = new Vector3(0, 0, 1), one = new Vector3(1, 1, 1); let n = 0;
    const put = (at: P3, yaw: number, pitch: number, roll: number) => { if (n >= 6) return; q.setFromAxisAngle(up, yaw).multiply(t.setFromAxisAngle(x, pitch)).multiply(t.setFromAxisAngle(z, roll)); this.logs.setMatrixAt(n++, this.m.compose(new Vector3(...at), q, one)); };
    if (this.ride) { const r = this.ride, w = runAt(r.s, r.side); put([w.x, w.y + 0.08 + r.up, w.z], w.yaw, Math.atan(w.steep) * 0.8, Math.sin(time * 9) * 0.35 * r.wobble); } else { const s = this.waits, w = runAt(s ?? 0, s === null ? 0 : 0.7); put([w.x, w.y + 0.1 + Math.sin(time * 1.4) * 0.05, w.z], w.yaw + Math.sin(time * 0.6) * 0.07, 0, Math.sin(time * 1.1) * 0.06); }
    // Somebody else on their way down.
    for (const o of p.g.others.all.values()) if (o.shown && o.mode === 'lounge' && ![...p.props.all.values()].some((d) => d.v.riders.includes(o.person.id))) put([o.at.x, o.at.y - 0.34, o.at.z], o.yaw, 0, 0);
    this.logs.count = n; this.logs.visible = true; this.logs.instanceMatrix.needsUpdate = true; void this.offAt;
  }
  scene(what: string): void { if (what === 'lake') { this.p.g.ui.line(W.lake, 14); this.p.g.ears.chord(1); if (this.p.me.at.z > 300 && !this.ride) this.p.lookTo(new Vector3(-4, -6, 366), 9, 6); } }
}
export { LOG_END };
