// What each quest needs in the place itself: a cup that still steams under a bridge, crows on a fence, fires along a road, two stumps for two flat logs.
// Every set is built when somebody first comes near, is one or two draws, and is taken off the stage again when they are far away.
import { DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import type { Object3D, Sprite } from 'three';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { tier } from '../engine/quality.ts';
import type { Lamp, Stage } from '../engine/stage.ts';
import { cut, dark, egg, fire, gold, iron, moss, ring, rope, sides, stone, tau, white, wood } from '../wilds/patches/joinery.ts';
import { glow, mesh } from './props.ts';
import { clamp, smoothstep } from '../../shared/noise.ts';
import { groundHeight } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import { FIRES, SPRINGS } from '../../shared/prop-list.ts';
import { GUST, gustAt } from '../../shared/props.ts';
import { here } from '../../shared/quest.ts';
import type { WorldView } from '../../shared/quest-room.ts';
import { HATCH } from '../../shared/far-solids.ts';
import { plainLog, bite } from '../../shared/log.ts';
import { LogMesh } from '../play/log-mesh.ts';
import type { Sound } from '../play/sound.ts';

const lite = tier === 'low';
export interface Air {
  dt: number; time: number; now: number; me: Vector3; world: WorldView; ears: Sound;
  /** How far somebody has come with a quest, me or whoever is nearest and at it. */
  at(quest: string): { who: Vector3; n: number; step: number; mine: boolean } | null;
  /** Is it one of mine now, and which step? */
  mine(quest: string): number | null;
}
export interface Stand { id: string; at: P3; r: number; build(): Object3D; tick?(a: Air, group: Object3D): void; lamps?: Lamp[] }

const land = (x: number, z: number): P3 => [x, groundHeight(x, z), z];
const near = (id: string, dx: number, dz: number): P3 => here([id, dx, dz]);
const lampAt = (p: P3, up = 0.8, radius = 6): Lamp => ({ x: p[0], y: -99, z: p[2], radius, color: [1.5, 0.82, 0.34], phase: 0, ...{ up: p[1] + up } }) as Lamp;
const light = (l: Lamp, on: boolean): void => { l.y = on ? (l as Lamp & { up: number }).up : -99; };

/** Where a stump throws you, and to where. */
export const SPRINGY: P3 = land(-41, 166);
/** The one on the rim of the frozen pond is a little stiffer. */
export const SPRINGS_UP: readonly { at: P3; up: number }[] = [{ at: SPRINGY, up: 15.5 }, { at: [-123.6, 41, 517.4], up: 12.6 }];
/** Where Burt's two logs stand, and where the loose ones lie. */
export const BESIDE_BURT: readonly P3[] = [near('flat-frog', -1.7, 0.9), near('flat-frog', 1.7, 0.9)];
export const LOOSE_LOGS: P3 = near('flat-frog', 4.6, 4.2);
export const BURT: P3 = near('flat-frog', 0, 0);
export const SHELL_TREES: readonly P3[] = ([[182, 257], [170, 255], [184, 249], [174, 260]] as const).map(([x, z]) => [x, 15.5, z]);
/** A little thinner in the middle, like Burt. */
export const flatLog = (wood: number) => { let l = plainLog(wood); for (const [p, d] of [[0.5, 26], [0.42, 14], [0.58, 14]] as const) l = bite(l, p, d, 2.6); return l; };

function crow(): Kit {
  const k = new Kit(41), ink = '#23222e';
  egg(k, 0, 0.2, 0, 0.15, 0.15, 0.24, ink, 8); egg(k, 0, 0.4, 0.17, 0.115, 0.115, 0.125, ink, 8); k.log([0, 0.39, 0.26], [0, 0.35, 0.45], 0.045, 0.008, { color: '#5b5a66' }, 6);
  k.log([0, 0.19, -0.18], [0, 0.12, -0.5], 0.09, 0.03, { color: ink }, 6);
  for (const s of sides) { egg(k, s * 0.13, 0.22, -0.05, 0.05, 0.12, 0.23, '#2f2e3d', 7); k.log([s * 0.05, 0.08, 0.03], [s * 0.05, -0.02, 0.05], 0.012, 0.012, { color: '#4a4335' }, 4); egg(k, s * 0.07, 0.43, 0.25, 0.026, 0.028, 0.02, white, 5); egg(k, s * 0.075, 0.43, 0.268, 0.013, 0.015, 0.012, '#111', 5); }
  return k;
}
export function bucket(): Mesh { const k = new Kit(42); k.turned([[0.2, 0], [0.26, 0.34], [0.235, 0.34], [0.185, 0.03], [0, 0.03]], iron, 14); ring(k, 0, 0.3, 0, 0.25, 0.016, gold); const m = mesh(k); m.rotation.x = Math.PI; m.position.y = 0.34; return m; }

/** The third plank: something knocks. */
class Door {
  private last = -1;
  private readonly plank: () => Object3D | null;
  constructor(plank: () => Object3D | null) { this.plank = plank; }
  readonly at: P3 = [HATCH[0], HATCH[1], HATCH[2]];
  /** Beats into this round of knocking, the same for everybody who hears it. */
  static beat(a: { now: number; world: WorldView }, left: readonly number[] = a.world.knock.beats): number { const long = (left.at(-1) ?? 3) + 4.5; return ((a.now / 600) % long + long) % long; }
  tick(a: Air, quiet: boolean): void {
    const far = Math.hypot(a.me.x - this.at[0], a.me.z - this.at[2]);
    if (far > 34 || quiet || a.world.door > a.now) { this.last = -1; return; }
    const b = Door.beat(a), i = a.world.knock.beats.findIndex((k) => b >= k && b < k + 0.24);
    if (i === this.last) return;
    this.last = i;
    if (i < 0) return;
    a.ears.thunk(this.at, 0.9); a.ears.log(45, this.at, 0.5);
    const plank = this.plank(); if (plank) plank.rotation.x -= 0.34;
  }
}
export { Door };

export function stands(plank: () => Object3D | null): { stands: Stand[]; door: Door } {
  const door = new Door(plank), list: Stand[] = [], m = new Matrix4(), q = new Quaternion(), v = new Vector3(), one = new Vector3(1, 1, 1), up = new Vector3(0, 1, 0);

  // Under the bridge: one chair, and somebody has just left.
  {
    const lamp = lampAt([HATCH[0], -0.9, HATCH[2]], 1.6, 6);
    list.push({ id: 'under-the-bridge', at: door.at, r: 40, lamps: [lamp], build() {
      const g = new Group(), k = new Kit(51); k.turned([[0.13, 0], [0.15, 0.3], [0.13, 0.3], [0.12, 0.03], [0, 0.03]], { color: '#c4553a' }, 12); k.tube([[0.14, 0.22, 0], [0.24, 0.2, 0], [0.22, 0.07, 0], [0.13, 0.07, 0]], 0.022, { color: '#c4553a' }, 5);
      k.board(0.5, 0.01, 0.2, 0.34, 0.012, 0.26, white); k.log([0.42, 0.03, 0.2], [0.66, 0.03, 0.28], 0.012, 0.004, dark, 5);
      const table = new Kit(52); table.log([0, -0.5, 0], [0, -0.03, 0], 0.09, 0.07, dark, 7); table.turned([[0, 0], [0.55, 0], [0.56, -0.05], [0, -0.06]], wood, 14, 0.25, 0, 0.1);
      const cup = mesh(k), t = mesh(table); g.add(cup, t); g.position.set(HATCH[0] + 0.9, -0.42, HATCH[2] + 0.2);
      const steam = glow('#f4e6d0', 0.7, 0.28); steam.name = 'steam'; g.add(steam); return g;
    }, tick(a, g) { g.visible = a.world.door > a.now || Math.hypot(a.me.x - HATCH[0], a.me.z - HATCH[2]) < 14; light(lamp, a.world.door > a.now); const s = g.getObjectByName('steam') as Sprite; const u = (a.time * 0.35) % 1; s.position.set(Math.sin(a.time) * 0.05, 0.35 + u * 0.9, 0); s.material.opacity = 0.34 * Math.sin(u * Math.PI); s.scale.setScalar(0.3 + u * 0.6); } });
  }

  // A stump with a spring in it, a hop away from the first print.
  for (const { at: stump } of SPRINGS_UP) list.push({ id: `springy-${stump[0] | 0}`, at: stump, r: 80, build() {
    const k = new Kit(53); k.log([0, -0.4, 0], [0, 0.16, 0], 0.72, 0.62, dark, 12);
    for (let i = 0; i < 4; i++) ring(k, 0, 0.2 + i * 0.09, 0, 0.36 - i * 0.02, 0.035, gold);
    k.log([0, 0.56, 0], [0, 0.7, 0], 0.66, 0.68, cut, 14); for (const r of [0.2, 0.42]) ring(k, 0, 0.7, 0, r, 0.014, wood); egg(k, 0.5, 0.1, 0.42, 0.22, 0.14, 0.2, moss);
    const g = mesh(k); g.position.set(...stump); return g;
  } });

  // Crows. They sit on the stacks until somebody is a good scarecrow.
  {
    const post = here('scarecrow-field/land'), perches: P3[] = [near('scarecrow-field', 5, -3), near('scarecrow-field', -5, -3), near('scarecrow-field', 5.4, -2.6)].map((p, i) => [p[0], p[1] + [2.95, 2.95, 2.7][i]!, p[2]]), at = perches.map((p) => new Vector3(...p)), from = perches.map((p) => new Vector3(...p)), on = [false, false, false], since = [9, 9, 9], goal = new Vector3();
    list.push({ id: 'crows', at: post, r: 70, build() { const i = new InstancedMesh(crow().build(), paint({ local: true }), 3); i.instanceMatrix.setUsage(DynamicDrawUsage); i.castShadow = !lite; i.frustumCulled = false; return i; }, tick(a, g) {
      const s = a.at('scarecrow'), n = s ? s.n : 0;
      for (let i = 0; i < 3; i++) {
        const want = n >= [7, 14, 20][i]!;
        if (want !== on[i]) { on[i] = want; from[i]!.copy(at[i]!); since[i] = 0; if (want) a.ears.voice([at[i]!.x, at[i]!.y, at[i]!.z], 'huh'); else a.ears.bonk([at[i]!.x, at[i]!.y, at[i]!.z], 2); }
        if (want && s) { const side = [0, 0.42, -0.42][i]!; goal.set(s.who.x + side, s.who.y + [1.62, 1.02, 1.02][i]!, s.who.z + 0.02); } else goal.set(...perches[i]!);
        since[i]! += a.dt; const u = clamp(since[i]! / 1.7), k = smoothstep(0, 1, u), sits = u >= 1; at[i]!.lerpVectors(from[i]!, goal, k); at[i]!.y += Math.sin(Math.PI * u) * 2.2;
        const yaw = sits ? (want ? i * 0.9 - 0.4 : Math.PI + i) + Math.sin(a.time * 0.7 + i * 2) * 0.7 : Math.atan2(goal.x - from[i]!.x, goal.z - from[i]!.z), peck = want && sits && i === 0 && Math.sin(a.time * 2.1) > 0.86 ? 0.55 : 0, flap = sits ? 0 : Math.sin(a.time * 26) * 0.35;
        q.setFromAxisAngle(up, yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), peck - (sits ? 0 : 0.3))); m.compose(at[i]!, q, one.set(1 + Math.abs(flap) * 1.6, 1 - flap * 0.4, 1)); (g as InstancedMesh).setMatrixAt(i, m);
        if (peck && Math.sin((a.time - a.dt) * 2.1) <= 0.86) a.ears.bonk([at[i]!.x, at[i]!.y, at[i]!.z], 1.5);
      }
      (g as InstancedMesh).instanceMatrix.needsUpdate = true;
    } });
  }

  // Burt's pool: two stumps, loose logs, and lanterns on the lily pads for when it becomes a chord.
  {
    const lamps = [lampAt(near('flat-frog', 2.8, 2.6), 0.5, 7), lampAt(near('flat-frog', -3, -1.6), 0.5, 7)], logs: LogMesh[] = []; let sang = -1, lit = 0;
    list.push({ id: 'burts-pool', at: BURT, r: 64, lamps, build() {
      const g = new Group(), k = new Kit(61);
      for (const [x, y, z] of BESIDE_BURT) { k.log([x, y - 0.6, z], [x, y + 0.22, z], 0.42, 0.36, dark, 10); k.log([x, y + 0.22, z], [x, y + 0.26, z], 0.36, 0.35, cut, 10); }
      const [lx, ly, lz] = LOOSE_LOGS; for (const [dx, dy, dz] of [[0, 0.2, 0], [0.42, 0.2, 0.1], [0.2, 0.55, 0.04]] as const) k.log([lx + dx, ly + dy, lz + dz - 0.7], [lx + dx, ly + dy, lz + dz + 0.7], 0.19, 0.18, wood, 9);
      g.add(new Mesh(k.build(), paint()));
      for (const [i, p] of BESIDE_BURT.entries()) { const l = new LogMesh(flatLog(i * 2)); l.mesh.position.set(p[0], p[1] + 0.88, p[2]); l.mesh.rotation.z = Math.PI / 2; l.mesh.visible = false; logs.push(l); g.add(l.mesh); }
      for (let i = 0; i < 9; i++) { const a = i * 2.4, s = glow(i % 2 ? '#8dffd0' : '#ffd27a', 1.5, 0.8), p = near('flat-frog', Math.cos(a) * (2.2 + (i % 3)), Math.sin(a) * (2.2 + (i % 3))); s.position.set(p[0], Math.max(p[1], -1.5) + 0.22, p[2]); s.name = 'firefly'; g.add(s); }
      return g;
    }, tick(a, g) {
      const mark = a.world.marks['worst-singer'], on = !!mark?.until && mark.until > a.now, part = a.at('worst-singer'), n = on ? 2 : part ? Math.floor(part.n) : 0;
      lit += ((on ? 1 : n * 0.12) - lit) * Math.min(1, a.dt * 1.2);
      logs.forEach((l, i) => { const show = i < n; if (show && !l.mesh.visible) l.mesh.scale.setScalar(0.2); l.mesh.visible = show; if (show) l.mesh.scale.lerp(one.set(1, 1, 1), Math.min(1, a.dt * 8)); });
      for (const l of lamps) light(l, lit > 0.3);
      for (const [i, s] of g.children.filter((c) => c.name === 'firefly').entries()) { s.visible = lit > 0.03; (s as Sprite).material.opacity = lit * (0.5 + 0.3 * Math.sin(a.time * 2 + i)); }
      if (Math.hypot(a.me.x - BURT[0], a.me.z - BURT[2]) > 34) return;
      const beat = Math.floor(a.now / 600); if (beat === sang || beat % 4) return; sang = beat;
      a.ears.frog(BURT); a.ears.log(44.6, BURT, 0.5);
      for (let i = 0; i < n; i++) { a.ears.log(44.6, BESIDE_BURT[i]!, 0.75, 0.6 * (i + 1)); if (on) a.ears.log(44.6 + [4, 7][i]!, BESIDE_BURT[i]!, 0.7, 1.2 + i * 0.05); }
      if (on && beat % 8 === 0) for (const [i, d] of [0, 4, 7, 12].entries()) a.ears.log(44.6 + d, BURT, 0.42, 1.8 + i * 0.04);
    } });
  }

  // The door on the roof, open, with supper behind it.
  {
    const p: P3 = [150, 21, 187.2], lamp = lampAt(p, 1.2, 6);
    list.push({ id: 'supper', at: p, r: 70, lamps: [lamp], build() { const s = new Mesh(new PlaneGeometry(1.25, 1.95), new MeshBasicMaterial({ color: '#ffc864', transparent: true, opacity: 0.9 })); s.position.set(p[0], p[1] + 0.98, p[2] + 0.13); const g = new Group(); g.add(s); const h = glow('#ffb24d', 5, 0.6); h.position.set(p[0], p[1] + 1.1, p[2] + 0.6); h.name = 'halo'; g.add(h); return g; }, tick(a, g) { const s = a.mine('upside-down-dinner') !== null || !!a.at('upside-down-dinner'); g.visible = s; light(lamp, s); const h = g.getObjectByName('halo') as Sprite; h.material.opacity = 0.45 + 0.16 * Math.sin(a.time * 3); } });
  }

  // Shells on old trunks, all at one height. They catch the light one after the other once you have sat long enough to see them.
  list.push({ id: 'shells', at: [177, 15.5, 254], r: 60, build() { const g = new Group(); for (const [x, y, z] of SHELL_TREES) { const s = glow('#e8fbff', 2.6, 0); s.material.depthTest = false; s.position.set(x, y, z); g.add(s); } return g; }, tick(a, g) { const s = a.at('hill-jetty'), n = s ? (s.step > 0 ? 99 : s.n - 7) : 0; g.children.forEach((c, i) => { const o = (c as Sprite).material; o.opacity += (clamp(n / 1.6 - i) * (0.55 + 0.2 * Math.sin(a.time * 2.4 + i)) - o.opacity) * Math.min(1, a.dt * 3); c.visible = o.opacity > 0.01; }); } });

  // Fires along the road and up the mountain. One iron basket each, and a flame for as long as somebody's flame has been by.
  {
    const lamps = FIRES.map((f) => lampAt(f.at, 1.35, 9)), flames = (): number[] => FIRES.map((_, i) => i).filter((i) => i > 0);
    let bowls: InstancedMesh, fires: InstancedMesh; const halos: Sprite[] = [];
    list.push({ id: 'fires', at: [0, 0, 300], r: 9999, lamps, build() {
      const g = new Group(), k = new Kit(71); k.log([0, -0.5, 0], [0, 0.72, 0], 0.09, 0.07, dark, 7); for (let i = 0; i < 3; i++) { const t = (i * tau) / 3; k.log([Math.sin(t) * 0.42, -0.3, Math.cos(t) * 0.42], [0, 0.6, 0], 0.045, 0.04, dark, 5); }
      k.turned([[0.1, 0.7], [0.34, 0.86], [0.42, 1.08], [0.37, 1.08], [0.3, 0.9], [0, 0.84]], iron, 12); for (let i = 0; i < 6; i++) { const t = (i * tau) / 6; k.log([Math.sin(t) * 0.2, 0.92, Math.cos(t) * 0.2], [Math.sin(t + 2) * 0.12, 1.24, Math.cos(t + 2) * 0.12], 0.05, 0.035, { color: '#3a2618', kind: 'bark' }, 5); }
      const f = new Kit(72); f.turned([[0, 0.92], [0.24, 1.02], [0.26, 1.2], [0.12, 1.6], [0, 1.9]], { ...fire, glow: 8 }, 8); f.turned([[0, 1], [0.12, 1.1], [0.1, 1.34], [0, 1.6]], { color: '#fff0b0', kind: 'glow', glow: 12 }, 6, 0.1, 0, 0.06);
      bowls = new InstancedMesh(k.build(), paint({ local: true }), FIRES.length - 1); fires = new InstancedMesh(f.build(), paint({ local: true }), FIRES.length - 1); fires.instanceMatrix.setUsage(DynamicDrawUsage); fires.castShadow = false; bowls.castShadow = false;
      for (const i of flames()) { const p = FIRES[i]!.at; bowls.setMatrixAt(i - 1, m.makeRotationY(i).setPosition(...p)); const h = glow('#ff9d3c', 4.4, 0.55); h.position.set(p[0], p[1] + 1.4, p[2]); h.visible = false; halos.push(h); g.add(h); }
      bowls.frustumCulled = fires.frustumCulled = false; g.add(bowls, fires); return g;
    }, tick(a) {
      let any = false;
      for (const i of flames()) { const p = FIRES[i]!.at, on = (a.world.fires[i] ?? 0) > a.now, k = on ? 1 : 0.0001, far = Math.hypot(p[0] - a.me.x, p[2] - a.me.z); any ||= on; light(lamps[i]!, on && far < 90); m.compose(v.set(p[0], p[1], p[2]), q.setFromAxisAngle(up, i + a.time * 0.8), one.set(k * (1 + 0.1 * Math.sin(a.time * 9 + i)), k * (1 + 0.16 * Math.sin(a.time * 12.7 + i * 2)), k)); fires.setMatrixAt(i - 1, m); const h = halos[i - 1]!; h.visible = on && far < 420; h.scale.setScalar(4.2 + 0.3 * Math.sin(a.time * 8 + i) + far * 0.012); }
      fires.visible = any; fires.instanceMatrix.needsUpdate = true;
    } });
  }

  // Springs on the Windy Steps: a stone lip and a bubble that never stops.
  {
    const bubbles: Sprite[] = [];
    list.push({ id: 'springs', at: [210, 20, 470], r: 170, build() {
      const g = new Group(), k = new Kit(73); for (const [x, y, z] of SPRINGS) k.at(x, y, z, 0, () => { for (let i = 0; i < 9; i++) { const t = (i * tau) / 9; k.rock(Math.sin(t) * 0.86, 0.1, Math.cos(t) * 0.86, 0.32, 0.26, 0.3, stone, 3); } k.turned([[0, 0.17], [0.76, 0.17], [0.8, 0.1], [0, 0.02]], { color: '#6fd0ee', kind: 'wet' }, 16); k.log([-0.95, 0, -0.2], [-0.95, 1.1, -0.2], 0.05, 0.045, dark, 6); k.board(-0.95, 1.05, -0.14, 0.5, 0.32, 0.04, { color: '#4a90b8' }); egg(k, -0.95, 1.05, -0.1, 0.07, 0.1, 0.02, white); });
      g.add(new Mesh(k.build(), paint())); for (const [x, y, z] of SPRINGS) { const s = glow('#c8f4ff', 0.9, 0.5); s.position.set(x, y + 0.3, z); bubbles.push(s); g.add(s); } return g;
    }, tick(a) { bubbles.forEach((b, i) => { const u = (a.time * 0.7 + i * 0.3) % 1; b.position.y = SPRINGS[i]![1] + 0.2 + u * 0.5; b.material.opacity = 0.5 * (1 - u); b.scale.setScalar(0.4 + u * 0.9); }); } });
  }

  // The wind on Whitetooth, so that you see it come.
  {
    const N = lite ? 34 : 70, seeds = Array.from({ length: N }, (_, i) => [((i * 97.3) % 26) - 13, ((i * 31.7) % 7) - 0.5, ((i * 53.9) % 26) - 13, 0.6 + ((i * 7.3) % 1)] as const); let whistled = 0;
    list.push({ id: 'gusts', at: [-214, 60, 508], r: 165, build() { const i = new InstancedMesh(new PlaneGeometry(1.9, 0.045), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, side: DoubleSide, depthWrite: false }), N); i.instanceMatrix.setUsage(DynamicDrawUsage); i.frustumCulled = false; return i; }, tick(a, g) {
      const w = gustAt(a.now, a.me.y, a.me.x, a.me.z), t = ((a.now % GUST.every) + GUST.every) % GUST.every, i = g as InstancedMesh; g.visible = w !== 'calm'; if (w === 'calm') return;
      if (w === 'soon' && whistled !== Math.floor(a.now / GUST.every)) { whistled = Math.floor(a.now / GUST.every); a.ears.leafOpen([a.me.x + 6, a.me.y + 2, a.me.z]); }
      const k = w === 'blows' ? 1 : (t / GUST.warn) * 0.35, run = w === 'blows' ? 30 : 9; (i.material as MeshBasicMaterial).opacity = 0.25 + 0.6 * k;
      seeds.forEach(([x, y, z, s], j) => { const along = ((((z + a.time * run * s) % 26) + 26) % 26) - 13; m.compose(v.set(a.me.x + along * 0.86 + x * 0.5, a.me.y + y + Math.sin(a.time * 6 + j) * 0.12, a.me.z + x * 0.86 - along * 0.5), q.setFromAxisAngle(up, 0.52), one.set(0.5 + k * 1.6 * s, 1, 1)); i.setMatrixAt(j, m); });
      i.count = Math.round(N * (0.35 + 0.65 * k)); i.instanceMatrix.needsUpdate = true;
    } });
  }
  return { stands: list, door };
}

/** Holds the stands: builds one a frame at most, and keeps only what is near on the stage. */
export class Stands {
  readonly group = new Group();
  private readonly all: { s: Stand; made: Object3D | null }[];
  private readonly stage: Stage;
  constructor(stage: Stage, list: readonly Stand[]) { this.stage = stage; this.all = list.map((s) => ({ s, made: null })); this.group.name = 'quest-stands'; }
  add(s: Stand): void { this.all.push({ s, made: null }); }
  tick(a: Air): void {
    let built = false;
    for (const h of this.all) {
      const { s } = h, on = Math.hypot(a.me.x - s.at[0], a.me.z - s.at[2]) < s.r + (h.made?.parent ? 8 : 0);
      if (on && !h.made && !built) { built = true; h.made = s.build(); h.made.name = s.id; void this.stage.prepare(h.made); }
      if (!h.made) continue;
      if (on && !h.made.parent) { this.group.add(h.made); for (const l of s.lamps ?? []) this.stage.lamps.push(l); }
      if (!on && h.made.parent) { h.made.removeFromParent(); for (const l of s.lamps ?? []) { const i = this.stage.lamps.indexOf(l); if (i >= 0) this.stage.lamps.splice(i, 1); } }
      if (on) s.tick?.(a, h.made);
    }
  }
}
export { rope };
