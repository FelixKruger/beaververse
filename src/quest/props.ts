// The things people move about, drawn. Where each one is comes from its own small record and the town's clock, so nothing here is ever asked of the server.
import { AdditiveBlending, CanvasTexture, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, SphereGeometry, Sprite, SpriteMaterial, Vector3 } from 'three';
import type { Object3D } from 'three';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { tier } from '../engine/quality.ts';
import type { Lamp, Stage } from '../engine/stage.ts';
import { sculpt } from '../wilds/bodies/folk.ts';
import { cut, dark, egg, fire, gold, ring, rope, sides, white, wood } from '../wilds/patches/joinery.ts';
import { buildThing } from '../make/build.ts';
import type { ThingView } from '../make/build.ts';
import { PUSH, wayAt, wayLength } from '../../shared/props.ts';
import type { PropView } from '../../shared/props.ts';
import type { P3 } from '../../shared/plan.ts';
import { BOOK } from '../../shared/quest-room.ts';

const lite = tier === 'low';
/** Whose body in the valley stands for which thing. That one is hidden, so that there is only ever one sofa. */
export const STANDS_FOR: Readonly<Record<string, string>> = { 'the-sofa': 'the-sofa', 'fish-bowl': 'bowl-fish', agnes: 'dinner-hedgehog', nibs: 'dinner-vole', otis: 'dinner-snail', 'the-bees': 'bees' };
export const mesh = (k: Kit): Mesh => { const m = new Mesh(k.build(), paint({ local: true })); m.castShadow = !lite; m.receiveShadow = true; return m; };

function oar(): Kit { const k = new Kit(12); k.log([0, 0, -1.3], [0, 0, 0.9], 0.05, 0.045, wood, 7); k.board(0, 0, 1.25, 0.32, 0.05, 0.85, cut); ring(k, 0, -0.2, 0, 0.06, 0.02, rope); return k; }
function torch(): Kit { const k = new Kit(14); k.log([0, -0.42, 0], [0, 0.3, 0.02], 0.045, 0.06, dark, 7); ring(k, 0, 0.24, 0, 0.08, 0.03, rope); k.log([0, 0.26, 0], [0, 0.42, 0], 0.085, 0.07, { color: '#2a1a12', kind: 'bark' }, 7); return k; }
function clay(): Kit { const k = new Kit(15); egg(k, 0, 0, 0, 0.3, 0.12, 0.22, { color: '#c16840', kind: 'wet' }, 9); for (const s of sides) k.board(s * 0.055, 0.112, 0.02, 0.085, 0.02, 0.2, dark); return k; }
/** A table with the cloth on, a hedgehog still eating, and pudding. */
function table(): Kit {
  const k = new Kit(16);
  k.board(0, 0.62, 0, 2.5, 0.12, 1.5, wood); k.board(0, 0.69, 0, 2.62, 0.03, 1.62, { color: '#f2e6cf', kind: 'cloth' });
  for (const s of sides) { k.board(s * 1.32, 0.52, 0, 0.03, 0.34, 1.62, { color: '#d8543a', kind: 'cloth' }); k.board(0, 0.52, s * 0.82, 2.62, 0.34, 0.03, { color: '#f2e6cf', kind: 'cloth' }); for (const t of sides) k.log([s * 1.05, -0.4, t * 0.55], [s * 1.05, 0.6, t * 0.55], 0.09, 0.08, dark, 6); }
  k.turned([[0, 0.71], [0.34, 0.72], [0.36, 0.78], [0, 0.79]], white, 12, 0.35, 0, -0.1); egg(k, 0.35, 0.93, -0.1, 0.26, 0.2, 0.26, { color: '#e0a64a' }); egg(k, 0.35, 1.14, -0.1, 0.06, 0.06, 0.06, '#c23727');
  k.turned([[0, 0.71], [0.12, 0.72], [0.16, 0.92], [0.13, 0.97], [0, 0.97]], { color: '#4d6e8a' }, 10, -0.55, 0, 0.3); k.tube([[-0.42, 0.9, 0.3], [-0.3, 0.93, 0.3], [-0.26, 1.0, 0.3]], 0.03, { color: '#4d6e8a' }, 5); k.lantern(-0.95, 0.98, -0.45, 0.42, 0);
  k.at(-0.1, 0.5, -0.95, 0, () => { sculpt(k, 'dinner-hedgehog'); }, 0, 0, 0.92);
  return k;
}
export function bodyOf(v: PropView): { group: Group; view: ThingView | null } {
  const group = new Group();
  if (v.kind === 'thing') {
    const [quest = '', name = ''] = v.id.split(':'), look = BOOK.get(quest)?.props?.[name]?.look, view = look ? buildThing(look) : null;
    if (view) group.add(view.group);
    return { group, view };
  }
  const k = v.kind === 'oar' ? oar() : v.kind === 'torch' ? torch() : v.kind === 'clay' ? clay() : v.kind === 'table' ? table() : new Kit(327);
  if (!k.size) sculpt(k, STANDS_FOR[v.id] ?? v.id);
  group.add(mesh(k));
  if (v.kind === 'bowl') {
    const glass = new Mesh(new SphereGeometry(0.607, 18, 12), new MeshBasicMaterial({ color: '#73cffc', side: DoubleSide, transparent: true, opacity: 0.17, depthWrite: false })); glass.position.y = 0.37; group.add(glass);
    const w = new Kit(5); w.turned([[0, -0.42], [0.3, -0.36], [0.5, -0.12], [0.55, 0.06], [0.5, 0.24], [0, 0.24]], { color: '#4fb6df', kind: 'wet' }, 16);
    const water = new Mesh(w.build(), new MeshBasicMaterial({ color: '#66c4ea', transparent: true, opacity: 0.42, depthWrite: false })); water.name = 'water'; water.position.y = 0.34; group.add(water);
  }
  return { group, view: null };
}

let glowMap: CanvasTexture | null = null;
/** A soft round light that always faces you. */
export function glow(color: string, size: number, opacity = 0.9): Sprite {
  if (!glowMap) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); glowMap = new CanvasTexture(c); }
  const s = new Sprite(new SpriteMaterial({ map: glowMap, color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return s;
}
/** A flame that anybody can stick on something. */
export function flameMesh(): Mesh { const k = new Kit(6); k.turned([[0, -0.1], [0.12, 0], [0.13, 0.12], [0.06, 0.32], [0, 0.46]], { ...fire, glow: 9 }, 7); const m = new Mesh(k.build(), paint({ local: true })); m.castShadow = false; return m; }

export interface Drawn { v: PropView; group: Group; view: ThingView | null; at: Vector3; yaw: number; from: Vector3; blend: number; flame: Mesh | null; halo: Sprite | null; lamp: Lamp | null; spin: number; hop: number; tilt: number; swing: number; said: number }
export interface Holder { at: Vector3; yaw: number; speed: number }

export class PropDraw {
  readonly group = new Group();
  readonly all = new Map<string, Drawn>();
  /** How long this frame took, so that a swarm is as fast on a slow computer as on a quick one. */
  private took = 0.017;
  private readonly stage: Stage;
  private readonly floor: (x: number, z: number, y: number) => number;
  private readonly slope: (x: number, z: number) => { s: number; x: number; z: number };
  constructor(stage: Stage, floor: PropDraw['floor'], slope: PropDraw['slope']) { this.stage = stage; this.floor = floor; this.slope = slope; this.group.name = 'props'; }

  set(v: PropView): Drawn | null {
    let d = this.all.get(v.id);
    if (v.gone) { if (d) { this.group.remove(d.group); d.view?.dispose(); this.dim(d); this.all.delete(v.id); } return null; }
    if (!d) {
      const { group, view } = bodyOf(v);
      d = { v, group, view, at: new Vector3(), yaw: 0, from: new Vector3(), blend: 0, flame: null, halo: null, lamp: null, spin: 0, hop: 0, tilt: 0, swing: 0, said: 0 };
      group.name = v.id; group.visible = false; this.all.set(v.id, d); this.group.add(group);
      if (v.kind === 'torch') { d.flame = flameMesh(); d.flame.position.y = 0.4; d.halo = glow('#ffab4a', 1.5, 0.55); d.halo.position.y = 0.6; group.add(d.flame, d.halo); d.lamp = { x: 0, y: -99, z: 0, radius: 7.5, color: [1.5, 0.82, 0.34], phase: 0 }; this.stage.lamps.push(d.lamp); }
    } else if (JSON.stringify(v.now) !== JSON.stringify(d.v.now)) { d.from.copy(d.at); d.blend = d.at.lengthSq() ? 0.16 : 0; }
    d.v = v;
    return d;
  }
  private dim(d: Drawn): void { if (!d.lamp) return; const i = this.stage.lamps.indexOf(d.lamp); if (i >= 0) this.stage.lamps.splice(i, 1); d.lamp = null; }
  clear(): void { for (const id of [...this.all.keys()]) this.set({ ...this.all.get(id)!.v, gone: true }); }

  /** Where it is right now, without drawing it. */
  place(d: Drawn, now: number, who: (id: string) => Holder | null): { at: P3; yaw: number; moving: number } {
    const s = d.v.now;
    if (s.s === 'rest') return { at: s.at, yaw: s.yaw, moving: 0 };
    if (s.s === 'go') { const ms = Math.max(0, now - s.t0), at = wayAt(s.way, ms), next = wayAt(s.way, ms + 90), v = Math.hypot(next[0] - at[0], next[2] - at[2]) / 0.09; return { at, yaw: s.how === 'ride' && v > 0.4 ? Math.atan2(next[0] - at[0], next[2] - at[2]) : s.yaw, moving: ms < wayLength(s.way) ? v : 0 }; }
    const a = who(s.by), b = s.two ? who(s.two) : null;
    if (!a) return { at: s.at, yaw: s.yaw, moving: 0 };
    if (d.v.kind === 'sofa') {
      if (b) { const x = (a.at.x + b.at.x) / 2, z = (a.at.z + b.at.z) / 2; return { at: [x, Math.min(a.at.y, b.at.y) + 0.42, z], yaw: Math.atan2(b.at.x - a.at.x, b.at.z - a.at.z) + Math.PI / 2, moving: a.speed }; }
      const x = a.at.x + Math.sin(a.yaw) * PUSH, z = a.at.z + Math.cos(a.yaw) * PUSH; return { at: [x, this.floor(x, z, a.at.y + 0.6), z], yaw: a.yaw + Math.PI, moving: a.speed };
    }
    // The swarm comes along behind, at its own pace. Everybody works that out for themselves.
    if (d.v.kind === 'bees') { const from = d.at.lengthSq() ? d.at : new Vector3(...s.at), gap = from.distanceTo(a.at), k = gap > 1.9 ? Math.min(1, (Math.min(5, gap * 1.5) * this.took) / gap) : 0, p = from.clone().lerp(a.at, k); return { at: [p.x, p.y, p.z], yaw: 0, moving: 1 }; }
    const side = d.v.kind === 'torch' ? 0.34 : d.v.id === 'oar-2' ? -0.36 : d.v.id === 'oar-1' ? 0.36 : 0, out = d.v.kind === 'torch' ? 0.42 : d.v.kind === 'clay' ? 0.46 : d.v.kind === 'oar' ? 0.1 : 0.66, up = d.v.kind === 'torch' ? 0.86 : d.v.kind === 'clay' ? 0.74 : d.v.kind === 'oar' ? 0.95 : 0.42;
    return { at: [a.at.x + Math.sin(a.yaw) * out + Math.cos(a.yaw) * side, a.at.y + up, a.at.z + Math.cos(a.yaw) * out - Math.sin(a.yaw) * side], yaw: a.yaw, moving: a.speed };
  }

  update(dt: number, time: number, now: number, eye: Vector3, who: (id: string) => Holder | null, swing: number): void {
    this.took = Math.min(0.12, dt);
    for (const d of this.all.values()) {
      const { at, yaw, moving } = this.place(d, now, who), s = d.v.now, held = s.s === 'held', { group } = d, kind = d.v.kind;
      d.at.set(...at);
      if (d.blend > 0) { d.blend = Math.max(0, d.blend - dt); const k = d.blend / 0.16; d.at.lerp(d.from, k * k); }
      const far = d.at.distanceTo(eye), shown = !d.v.inside && far < (kind === 'sofa' || kind === 'table' ? 190 : 85);
      group.visible = shown;
      if (d.lamp) { const lit = d.v.level > 0 && shown; d.lamp.x = d.at.x; d.lamp.y = lit ? d.at.y + 0.6 : -99; d.lamp.z = d.at.z; if (d.flame) { d.flame.visible = lit; d.flame.scale.set(1 + 0.14 * Math.sin(time * 17), 0.85 + 0.25 * Math.sin(time * 11.3 + 1) + Math.min(0.5, moving * 0.04), 1); d.flame.rotation.x = -Math.min(0.9, moving * 0.12); } if (d.halo) { d.halo.visible = lit; d.halo.scale.setScalar(1.4 + 0.12 * Math.sin(time * 9)); } }
      if (!shown) continue;
      d.yaw = held || s.s === 'go' ? yaw : d.yaw + Math.atan2(Math.sin(yaw - d.yaw), Math.cos(yaw - d.yaw)) * Math.min(1, dt * 8);
      group.position.copy(d.at); group.rotation.set(0, d.yaw, 0, 'YXZ'); group.scale.setScalar(1);
      if (s.s === 'go' && s.how === 'fly') {
        const u = Math.min(1, (now - s.t0) / Math.max(1, wayLength(s.way)));
        if (kind === 'guest') { const slow = d.v.id === 'otis'; group.rotation.x = slow ? Math.sin(u * Math.PI) * 0.5 : u * Math.PI * 4; const st = 1 + 0.16 * Math.sin(u * 24) * (1 - u); group.scale.set(1 / Math.sqrt(st), st, 1 / Math.sqrt(st)); if (slow) group.rotation.z = Math.sin(time * 2) * 0.2; }
        else if (kind === 'sofa') { group.rotation.x = -Math.sin(Math.min(1, u * 1.5) * Math.PI) * 0.7; group.rotation.z = Math.sin(u * 9) * 0.14 * (1 - u); }
        else group.rotation.x = u * Math.PI * 2;
      }
      if (kind === 'sofa' && !(s.s === 'go' && (s.how === 'fly' || s.how === 'sling')) && !(held && s.two)) {
        // It lies on the hill like anything with four legs.
        const l = this.slope(d.at.x, d.at.z), on = d.at.y - this.floor(d.at.x, d.at.z, d.at.y + 0.5) < 0.6 ? 1 : 0.3, a = Math.min(0.9, Math.atan(l.s)) * on, fx = Math.sin(d.yaw), fz = Math.cos(d.yaw), want = -(l.x * fx + l.z * fz) * a, roll = (l.x * fz - l.z * fx) * a;
        d.tilt += (want - d.tilt) * Math.min(1, dt * 7); group.rotation.x = d.tilt; group.rotation.z = roll; group.position.y += 0.06;
        if (s.s === 'go' && s.how === 'ride') group.rotation.z += Math.sin(time * 13) * 0.03;
        if (held && moving > 0.3) group.rotation.z += Math.sin(time * 9) * 0.025;
      }
      if (s.s === 'go' && s.how === 'sling') group.rotation.x = ((now - s.t0) / 1000) * 1.6;
      if (kind === 'bowl') { const w = group.getObjectByName('water'); if (w) { const mine = held ? swing : 0; d.swing += (mine - d.swing) * Math.min(1, dt * 6); w.scale.y = Math.max(0.12, d.v.level); w.position.y = 0.34 - (1 - d.v.level) * 0.36; w.rotation.x = Math.sin(time * 6.5) * 0.5 * d.swing; w.rotation.z = Math.cos(time * 5.2) * 0.34 * d.swing; } if (s.s === 'rest') group.position.y += 0.1; }
      if (kind === 'oar') { if (held) { group.rotation.x = -1.12; group.rotation.z = d.v.id === 'oar-1' ? -0.16 : 0.16; } else group.position.y += 0.08; }
      if (kind === 'torch' && held) group.rotation.x = 0.25;
      if (kind === 'clay') group.scale.setScalar(1 + (d.v.level < 0.5 ? 0.12 * Math.sin(time * 5) : 0));
      if (kind === 'guest' && s.s === 'rest') { group.position.y += Math.abs(Math.sin(time * 2.6 + d.at.x)) * 0.05; group.rotation.z = Math.sin(time * 1.7 + d.at.x) * 0.05; }
      if (kind === 'table') { group.position.y -= 0.35; group.rotation.z = Math.sin(time * 1.9) * 0.05; group.rotation.x = Math.sin(time * 1.4) * 0.05; }
      if (kind === 'bees') { group.rotation.y = time * 1.6; group.position.y += 0.3 * Math.sin(time * 2.2); }
      d.view?.update(dt, time / 0.6);
    }
  }
}

/** Where a slap would send it: a row of dots, and a ring where it comes down. */
export class Aim {
  readonly group = new Group();
  private readonly dots: InstancedMesh;
  private readonly ring: Mesh;
  private readonly m = new Matrix4();
  constructor() {
    this.dots = new InstancedMesh(new SphereGeometry(0.085, 8, 6), new MeshBasicMaterial({ color: '#fff0c8', transparent: true, opacity: 0.92 }), 26); this.dots.instanceMatrix.setUsage(DynamicDrawUsage); this.dots.frustumCulled = false; this.dots.renderOrder = 5;
    this.ring = new Mesh(new RingGeometry(0.5, 0.72, 28), new MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.9, side: DoubleSide, depthWrite: false })); this.ring.renderOrder = 5;
    this.group.add(this.dots, this.ring); this.group.visible = false; this.group.name = 'aim';
  }
  show(way: readonly (readonly [number, number, number, number])[], until: number, good: boolean, time: number, lift = 0.4): void {
    this.group.visible = true;
    let n = 0; const one = new Vector3(1, 1, 1), q = new Quaternion();
    for (; n < 26; n++) { const ms = ((n + ((time * 1.4) % 1)) / 26) * until, p = wayAt(way as [number, number, number, number][], ms); this.m.compose(new Vector3(p[0], p[1] + lift, p[2]), q, one.setScalar(0.7 + 0.5 * (1 - n / 26))); this.dots.setMatrixAt(n, this.m); }
    this.dots.count = n; this.dots.instanceMatrix.needsUpdate = true;
    const e = wayAt(way as [number, number, number, number][], until); this.ring.position.set(e[0], e[1] + 0.08, e[2]); this.ring.rotation.x = -Math.PI / 2; this.ring.scale.setScalar(good ? 1.25 + 0.1 * Math.sin(time * 12) : 1);
    (this.ring.material as MeshBasicMaterial).color.set(good ? '#8dff9a' : '#ffb347'); (this.dots.material as MeshBasicMaterial).color.set(good ? '#d9ffd0' : '#fff0c8');
  }
  hide(): void { this.group.visible = false; }
}
export const lifted = (o: Object3D, y: number): Object3D => { o.position.y = y; return o; };
export { gold };
