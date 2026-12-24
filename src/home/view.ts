import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { buildThing } from '../make/build.ts';
import type { ThingView } from '../make/build.ts';
import { LOTS } from '../../shared/far-places.ts';
import type { Lot } from '../../shared/far-places.ts';
import { groundHeight } from '../../shared/plan.ts';
import { PAINTS, ROOFS, showPlot, workCount } from '../../shared/home.ts';
import type { Cell, HomePiece, HomePlot, Piece, Placement } from '../../shared/home.ts';
import { paint } from '../engine/paint.ts';
import { tier } from '../engine/quality.ts';
import type { Lamp, Stage } from '../engine/stage.ts';
import { Kit } from '../engine/kit.ts';
import { pieceShape } from './pieces.ts';

type Shape = Piece | 'path' | 'stake' | 'hedge' | 'far' | 'smoke' | 'lawn' | 'leg' | 'carrier';
export interface DisplayLot extends Lot { floor?: number }
interface Stamp { kind: Shape; at: Vector3; yaw: number; scale: Vector3; color?: string; seed?: number }
const upright = new Vector3(0, 1, 0);
const white = new Color(1, 1, 1);
const stain = new Color();
const lots = new Map(LOTS.map(l => [l.id, l]));
export const lotOf = (id: string): Lot | undefined => lots.get(id);
export function homeAt(lot: DisplayLot, [x, y, z]: Cell): Vector3 {
  const c = Math.cos(lot.yaw), s = Math.sin(lot.yaw);
  return new Vector3(lot.x + (x * c + z * s) / 2, (lot.floor ?? groundHeight(lot.x, lot.z)) + y / 2, lot.z + (z * c - x * s) / 2);
}
export function homeCell(lot: Lot, p: Vector3): Cell {
  const x = p.x - lot.x, z = p.z - lot.z, c = Math.cos(lot.yaw), s = Math.sin(lot.yaw);
  return [Math.round(2 * (x * c - z * s)), Math.round(2 * (p.y - groundHeight(lot.x, lot.z))), Math.round(2 * (z * c + x * s))];
}

/** One batch per shape, across the row. The far silhouette shares a single batch. */
export class HomeView {
  readonly group = new Group();
  readonly chalk = new Group();
  private readonly geometries = new Map<string, BufferGeometry>();
  private readonly wood = paint();
  private readonly chalkPaint = new MeshBasicMaterial({ color: '#fff3cb', opacity: .46, transparent: true, depthWrite: false, wireframe: false });
  private readonly smokePaint = new MeshBasicMaterial({ color: '#cfb9a1', opacity: .23, transparent: true, depthWrite: false });
  private readonly stage: Stage;
  private lodges: readonly HomePlot[] = [];
  private display: ReadonlyMap<string, DisplayLot> = lots;
  private focus = '';
  private seedLot = '';
  private stamp = '';
  private lights: Lamp[] = [];
  private smoke: { at: Vector3; seed: number }[] = [];
  private smokeMesh: InstancedMesh | null = null;
  private carriers: InstancedMesh | null = null;
  private rainAt: Vector3 | null = null;
  private readonly rainPoints = new Float32Array(36);
  private readonly rainLines = new LineSegments(new BufferGeometry().setAttribute('position', new BufferAttribute(this.rainPoints, 3)), new LineBasicMaterial({ color: '#c9d1cc', transparent: true, opacity: .44 }));
  private readonly ornaments = new Group();
  private readonly carved = new Map<string, { tree: ThingView; shape: string }>();
  private readonly mat = new Matrix4();
  private readonly rot = new Quaternion();
  detailAll = false;

  constructor(stage: Stage) {
    this.stage = stage;
    this.group.name = 'Homes';
    this.chalk.name = 'Home chalk';
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    stage.scene.add(this.group, this.chalk, this.rainLines, this.ornaments);
  }
  plots(plots: readonly HomePlot[], selected: string, free: string, layout?: readonly DisplayLot[]): void {
    this.display = layout ? new Map(layout.map(l => [l.id, l])) : lots;
    this.lodges = plots;
    this.focus = selected;
    this.seedLot = free;
    this.stamp = '!';
  }
  visible(on: boolean): void { this.group.visible = this.ornaments.visible = on; }
  ghost(lot: Lot | undefined, parts: readonly Placement[]): void {
    const stamps = lot ? parts.map(p => this.piece(lot, p)) : [];
    this.batch(this.chalk, stamps, true);
  }
  rain(lot: Lot | undefined, patch?: Placement | null): void {
    this.rainAt = lot && patch ? homeAt(lot, patch.at) : null;
    this.rainLines.visible = this.rainAt !== null;
  }
  get batches(): number { return this.group.children.length; }
  get batchTriangles(): number {
    return this.group.children.reduce((sum, child) => {
      const m = child as InstancedMesh;
      return sum + (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) * m.count / 3;
    }, 0);
  }
  tick(now: number): void {
    const detail = this.lodges.map(p => this.near(p) ? '1' : '0').join('');
    const key = detail + this.lodges.map(p => p.work ? ':' + workCount(p.work, now) : '').join('');
    if (this.stamp !== key || !key && this.seedLot && !this.group.children.length) { this.stamp = key; this.rebuild(now); }
    const rain = this.rainAt;
    if (rain) {
      for (let i = 0; i < 6; i++) {
        const t = (now / 480 + i * .217) % 1, x = rain.x + Math.sin(i * 2.4) * .51, z = rain.z + Math.cos(i * 2.4) * .53, y = rain.y + .56 - t * 2.25;
        this.rainPoints.set([x, y, z, x + .024, y + .19, z], i * 6);
      }
      this.rainLines.geometry.getAttribute('position').needsUpdate = true;
    }
    if (this.carriers) {
      let i = 0;
      for (const p of this.lodges) {
        const w = p.work, lot = this.display.get(p.lot);
        if (!w?.agent || !lot || !this.near(p)) continue;
        const count = workCount(w, now), step = w.steps[count];
        const to = step?.do === 'place' ? step.part.at : step?.do === 'move' ? step.at : p.parts.find(q => q.id === (step && 'id' in step ? step.id : ''))?.at;
        const from = homeAt(lot, [5, 1, 11]), end = homeAt(lot, to ?? [0, 1, 0]), t = Math.max(0, Math.min(1, (now - w.start - count * w.every) / w.every));
        from.lerp(end, t);
        from.y += .18 + Math.sin(t * Math.PI) * .78;
        this.carriers.setMatrixAt(i++, this.mat.makeRotationY(lot.yaw + t * .55).setPosition(from));
      }
      this.carriers.count = i;
      this.carriers.instanceMatrix.needsUpdate = true;
    }
    if (!this.smokeMesh) return;
    let i = 0;
    for (const { at, seed } of this.smoke) for (let j = 0; j < 3; j++) {
      const t = (now / 4200 + j / 3 + seed * .14) % 1, s = .10 + t * .39;
      this.mat.makeScale(s, s * .81, s);
      this.mat.setPosition(at.x + t * t * .99, at.y + t * 2.55, at.z + Math.sin(t * 3.4 + seed) * t * .28);
      this.smokeMesh.setMatrixAt(i++, this.mat);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
  }
  private near(p: HomePlot): boolean {
    const lot = this.display.get(p.lot);
    return !!lot && (this.detailAll || this.focus === p.owner || Math.hypot(this.stage.focus.x - lot.x, this.stage.focus.z - lot.z) < (tier === 'low' ? 44 : 76));
  }
  private piece(lot: Lot, p: Placement): Stamp {
    const seed = Math.abs(p.at[0] * 13 + p.at[2] * 17 + p.at[1] * 11) % 3;
    return { kind: p.piece, at: homeAt(lot, p.at), yaw: lot.yaw + p.turn * Math.PI / 12,
      scale: new Vector3(1, p.piece === 'post' || p.piece === 'deck' ? 1 + p.at[1] * .14 : .98 + seed * .02, 1),
      ...(p.paint === undefined ? {} : { color: PAINTS[p.paint] }), seed };
  }
  private roof(lot: Lot, parts: readonly HomePiece[], out: Stamp[]): void {
    const remaining = new Set(parts.filter(p => ROOFS.includes(p.piece)));
    for (const p of remaining) {
      remaining.delete(p);
      const companions = [p], [x, y, z] = p.at;
      // A complete rectangle becomes one mound. An L keeps the open corner.
      const take = (px: number, pz: number) => [...remaining].find(q => q.piece === p.piece && q.at[0] === px && q.at[1] === y && q.at[2] === pz && q.paint === p.paint);
      const east = take(x + 4, z), west = take(x - 4, z), side = east ?? west;
      const south = take(x, z + 4), north = take(x, z - 4), end = south ?? north;
      const diagonal = side && end && take(side.at[0], end.at[2]);
      if (p.piece === 'shingle' && end) { companions.push(end); remaining.delete(end); }
      if (p.piece === 'stick-dome' || p.piece === 'turf') {
        if (side) { companions.push(side); remaining.delete(side); }
        if (end && (!side || diagonal)) { companions.push(end); remaining.delete(end); }
        if (diagonal) { companions.push(diagonal); remaining.delete(diagonal); }
      }
      const stamp = this.piece(lot, p);
      if (companions.length > 1) {
        const xx = companions.map(q => q.at[0]), zz = companions.map(q => q.at[2]);
        const a = Math.min(...xx), b = Math.max(...xx), c = Math.min(...zz), d = Math.max(...zz);
        stamp.at = homeAt(lot, [(a + b) / 2, y, (c + d) / 2]);
        stamp.scale.set(1 + (b - a) / 4 * .82, 1.22, 1 + (d - c) / 4 * .82);
        stamp.yaw = lot.yaw;
      }
      out.push(stamp);
    }
  }
  private rebuild(now: number): void {
    for (const l of this.lights) { const i = this.stage.lamps.indexOf(l); if (i !== -1) this.stage.lamps.splice(i, 1); }
    this.lights = [];
    this.smoke = [];
    const ornaments = new Set<string>();
    const out: Stamp[] = [];
    let carriers = 0;
    const stake = this.display.get(this.seedLot);
    if (stake) out.push({ kind: 'stake', at: homeAt(stake, [0, 0, 11]), yaw: stake.yaw, scale: new Vector3(1, 1, 1) });
    for (const plot of this.lodges) {
      const lot = this.display.get(plot.lot);
      if (!lot) continue;
      const parts = showPlot(plot, now);
      if (plot.hedge) {
        for (let i = -2; i <= 2; i++) out.push({ kind: 'hedge', at: homeAt(lot, [i * 5, 0, 9]), yaw: lot.yaw, scale: new Vector3(1, 1, 1) });
        continue;
      }
      if (!this.near(plot)) {
        if (parts.length) out.push({ kind: 'far', at: homeAt(lot, [0, 3, 0]), yaw: lot.yaw, scale: new Vector3(2.05, 1.22, 1.91) });
        continue;
      }
      if (lot.floor !== undefined) out.push({ kind: 'lawn', at: homeAt(lot, [0, 0, 0]), yaw: lot.yaw, scale: new Vector3(1, 1, 1) });
      if (plot.work?.agent) carriers++;
      let lamps = 0;
      const pairedWindows = new Set<string>();
      const hearth = parts.some(p => p.piece === 'hearth');
      for (const p of parts) {
        if (ROOFS.includes(p.piece) || pairedWindows.has(p.id)) continue;
        const stamp = this.piece(lot, p);
        if (p.piece === 'amber-window') {
          const [x, y, z] = p.at, side = p.turn % 12 === 6;
          const mate = parts.find(q => q.piece === 'amber-window' && q.turn === p.turn && q.paint === p.paint && !pairedWindows.has(q.id) && q.id !== p.id && q.at[1] === y &&
            (side ? q.at[0] === x && Math.abs(q.at[2] - z) === 4 : q.at[2] === z && Math.abs(q.at[0] - x) === 4));
          if (mate) { pairedWindows.add(mate.id); pairedWindows.add(p.id); stamp.at = homeAt(lot, [(x + mate.at[0]) / 2, y, (z + mate.at[2]) / 2]); stamp.scale.x = 1.91; }
        }
        if (p.thing) {
          const key = plot.owner + ':' + p.id, shape = JSON.stringify(p.thing);
          ornaments.add(key);
          let carved = this.carved.get(key);
          if (!carved || carved.shape !== shape) {
            if (carved) { carved.tree.group.removeFromParent(); carved.tree.dispose(); }
            carved = { shape, tree: buildThing(p.thing, { size: .5 }) };
            this.carved.set(key, carved);
            this.ornaments.add(carved.tree.group);
          }
          carved.tree.group.position.copy(stamp.at).add(new Vector3(0, .08, 0));
          carved.tree.group.rotation.y = stamp.yaw;
          continue;
        }
        if (p.piece === 'deck' && p.at[1] > 0) {
          for (const dx of [-1.55, 1.55]) for (const dz of [-1.55, 1.55]) out.push({
            kind: 'leg', at: homeAt(lot, [p.at[0] + dx, p.at[1], p.at[2] + dz]), yaw: lot.yaw, scale: new Vector3(1, p.at[1] / 2, 1),
          });
          for (const [dx, dz, angle] of [[2, 0, 6], [-2, 0, 6], [0, 2, 0], [0, -2, 0]] as const) {
            if (!parts.some(q => q.piece === 'deck' && q.at[1] === p.at[1] && q.at[0] === p.at[0] + dx * 2 && q.at[2] === p.at[2] + dz * 2)) {
              out.push(this.piece(lot, { id: '', piece: 'low-rail', at: [p.at[0] + dx, p.at[1], p.at[2] + dz], turn: angle }));
            }
          }
        }
        if (p.piece === 'chimney') stamp.at.y -= .36;
        out.push(stamp);
        if (p.piece === 'chimney' && hearth && (!p.job?.startsWith('starter-') || parts.some(q => q.id === 'roof-patch'))) this.smoke.push({ at: stamp.at.clone().add(new Vector3(.12, 1, 0)), seed: stamp.seed ?? 0 });
        if (lamps < 2 && (p.piece === 'lantern' || p.piece === 'amber-window' || p.piece === 'hearth')) {
          this.lights.push({ x: stamp.at.x + Math.sin(stamp.yaw) * .45, y: stamp.at.y + .92, z: stamp.at.z + Math.cos(stamp.yaw) * .45, radius: 3, color: [.96, .42, .12], phase: 0 });
          lamps++;
        }
        if (p.piece === 'round-door' && p.turn === 0) for (let z = p.at[2] + 2; z < 16; z += 2) {
          const x = p.at[0] * (16 - z) / (16 - p.at[2]) + Math.sin(z) * .24;
          out.push({ kind: 'path', at: homeAt(lot, [x, 0, z]), yaw: lot.yaw, scale: new Vector3(1, 1, 1) });
        }
      }
      this.roof(lot, parts, out);
      if (plot.present) out.push(this.piece(lot, plot.present));
    }
    for (const [key, carved] of this.carved) if (!ornaments.has(key)) { carved.tree.group.removeFromParent(); carved.tree.dispose(); this.carved.delete(key); }
    this.stage.lamps.push(...this.lights);
    this.batch(this.group, out, false);
    this.carriers = carriers ? new InstancedMesh(this.shape('carrier', 0), this.wood, carriers) : null;
    if (this.carriers) { this.carriers.frustumCulled = false; this.group.add(this.carriers); }
    this.smokeMesh = this.smoke.length ? new InstancedMesh(this.shape('smoke', 0), this.smokePaint, this.smoke.length * 3) : null;
    if (this.smokeMesh) { this.smokeMesh.frustumCulled = false; this.group.add(this.smokeMesh); }
  }
  private shape(kind: Shape, seed: number): BufferGeometry {
    const key = kind + seed;
    let g = this.geometries.get(key);
    if (!g) {
      g = kind === 'smoke' ? new Kit(17).rock(0, 0, 0, 1, 1, 1, { color: '#e2d0bf' }, 5).build() : pieceShape(kind, 91 + seed * 97);
      this.geometries.set(key, g);
    }
    return g;
  }
  private batch(group: Group, stamps: Stamp[], chalk: boolean): void {
    for (const child of [...group.children]) { group.remove(child); (child as InstancedMesh).dispose(); }
    const batches = new Map<string, Stamp[]>();
    for (const s of stamps) {
      const seed = tier === 'high' && !chalk ? (s.seed ?? 0) : 0, key = s.kind + seed;
      const batch = batches.get(key);
      if (batch) batch.push(s); else batches.set(key, [s]);
    }
    // Rare pieces use one geometry even on high, keeping a full palette inside the draw budget.
    const separate = batches.size <= 46;
    if (!separate) {
      batches.clear();
      for (const s of stamps) {
        const key = s.kind + '0', batch = batches.get(key);
        if (batch) batch.push(s); else batches.set(key, [s]);
      }
    }
    for (const stamps of batches.values()) {
      const first = stamps[0]!, m = new InstancedMesh(this.shape(first.kind, separate && tier === 'high' && !chalk ? (first.seed ?? 0) : 0), chalk ? this.chalkPaint : this.wood, stamps.length);
      m.receiveShadow = !chalk;
      m.castShadow = !chalk && tier !== 'low';
      m.frustumCulled = false;
      const colored = !chalk && stamps.some(s => s.color);
      for (const [i, s] of stamps.entries()) {
        m.setMatrixAt(i, this.mat.compose(s.at, this.rot.setFromAxisAngle(upright, s.yaw), s.scale));
        if (colored) m.setColorAt(i, s.color ? stain.set(s.color).lerp(white, .54) : white);
      }
      group.add(m);
    }
  }
}
