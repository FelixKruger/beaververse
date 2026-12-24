import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { buildThing } from '../make/build.ts';
import type { ThingView } from '../make/build.ts';
import { GREENS, LOTS } from '../../shared/far-places.ts';
import type { Lot } from '../../shared/far-places.ts';
import { groundHeight } from '../../shared/plan.ts';
import { PAINTS, PIECES, ROOFS, showPlot, workCount } from '../../shared/home.ts';
import type { Cell, HomePiece, HomePlot, Piece, Placement } from '../../shared/home.ts';
import { makePaint } from '../engine/paint.ts';
import { tier } from '../engine/quality.ts';
import { carved as carve } from '../engine/ready.ts';
import { sliced } from '../engine/slices.ts';
import type { Lamp, Stage } from '../engine/stage.ts';
import { Kit } from '../engine/kit.ts';
import { roofRuns } from './roofs.ts';
import { dryRun } from './water.ts';
import { tendGrass, signs } from './grounds.ts';
import { chalkLines, outline } from './chalk.ts';
import { pieceShape } from './pieces.ts';

type Shape = Piece | 'bell' | 'bay' | 'dry' | 'spill' | 'shore' | 'yard' | 'green' | 'sluice' | 'path' | 'stake' | 'hedge' | 'far' | 'smoke' | 'lawn' | 'leg' | 'carrier';
export interface DisplayLot extends Lot { floor?: number }
interface Stamp { kind: Shape; at: Vector3; yaw: number; scale: Vector3; color?: string; seed?: number; dry?: boolean }
/** One batch, worked out beside the picture and put into it in one go. */
interface Batch { key: string; seed: number; stamps: Stamp[]; places: Float32Array; tints: Float32Array }
/** These come from a placed piece, so on a wide screen each has three looks. */
const varied: Shape[] = [...Object.keys(PIECES) as Piece[], 'bell', 'bay', 'dry', 'spill', 'sluice'];
const single: Shape[] = ['shore', 'yard', 'green', 'path', 'stake', 'hedge', 'far', 'leg', 'carrier'];
const variety = tier === 'high' ? 3 : 1;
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

/** One batch per shape, across the row. The far silhouette shares a single batch. Batches are filled again, never thrown away. */
export class HomeView {
  readonly group = new Group();
  readonly chalk = chalkLines();
  private readonly geometries = new Map<string, BufferGeometry>();
  private readonly wood = makePaint({ gobo: .28 });
  /** The same paint for what is baked into one piece. Sharing one would have the driver change shaders back and forth. */
  private readonly baked = makePaint({ gobo: .28 });
  private readonly pool = new Map<string, InstancedMesh>();
  private stocking: Promise<void> | null = null;
  private busy = false;
  private again = false;
  private now = 0;
  private readonly names = new Group();
  private titles = '';
  stakeName = '';
  private extras: Mesh<BufferGeometry> | null = null;
  private readonly gates = new Set<string>();
  private readonly wheels: { mesh: InstancedMesh; i: number; stamp: Stamp }[] = [];
  private puffAt: Vector3 | null = null;
  private puffStart = 0;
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
  readonly sight = { value: new Vector3() };
  readonly cutaway = { value: false };
  private readonly carved = new Map<string, { tree: ThingView; shape: string }>();
  private readonly mat = new Matrix4();
  private readonly spin = new Matrix4();
  private readonly rot = new Quaternion();
  detailAll = false;

  constructor(stage: Stage) {
    this.stage = stage;
    for (const wood of [this.wood, this.baked]) {
    wood.userData.flash.value = .16;
    const compile = wood.onBeforeCompile;
    wood.customProgramCacheKey = () => 'home-water';
    wood.onBeforeCompile = (shader, gl) => {
      compile.call(wood, shader, gl);
      shader.uniforms.uSight = this.sight;
      shader.uniforms.uCutaway = this.cutaway;
      // Feather a small opening through anything blocking the active chalk mark.
      shader.fragmentShader = 'uniform vec3 uSight;\nuniform bool uCutaway;\n' + shader.fragmentShader.replace('void main() {', `
        void main() {
          if (uCutaway) {
            vec3 ray = normalize(cameraPosition - uSight), delta = vWPos - uSight;
            float along = dot(ray,delta);
            float radius = length(delta - along*ray);
            float grain = fract(dot(floor(gl_FragCoord.xy),vec2(.75488,.56984)));
            if (along > .52 && radius < .61 + .42*grain) discard;
          }`).replace('paintGloss = 0.8;', `
        vec2 current = vWPos.xz + vec2(vWPos.y, -uTime*.32);
        float swirl = texture2D(uDetail,current*.34).r;
        float ripple = sin(12.*vWPos.y + 6.*current.y + 13.*swirl - uTime*1.5);
        float foam = smoothstep(.81,1., ripple)*smoothstep(.34,.82,texture2D(uDetail,vWPos.xz*.65-uTime*.13).r);
        c *= 1.15 + .32*ripple;
        paintGlow += vec3(.35,.68,.8)*(.04+.31*foam);
        paintGloss = .94;`);
    };
    }
    this.group.add(this.names);
    this.group.name = 'Homes';
    this.chalk.name = 'Home chalk';
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    stage.scene.add(this.group, this.chalk, this.rainLines);
  }
  plots(plots: readonly HomePlot[], selected: string, free: string, layout?: readonly DisplayLot[]): void {
    if (this.focus !== selected) this.gates.clear();
    this.display = layout ? new Map(layout.map(l => [l.id, l])) : lots;
    this.lodges = plots;
    this.focus = selected;
    this.seedLot = free;
    this.stamp = '!';
  }
  visible(on: boolean): void { this.group.visible = on; }
  ghost(lot: Lot | undefined, parts: readonly Placement[], simplify=false): void {
    this.chalk.geometry.dispose();
    this.chalk.geometry = lot && parts.length ? outline(lot, parts, homeAt, simplify) : new BufferGeometry();
    this.chalk.visible = !!parts.length;
  }
  puff(at: Vector3, now: number) {
    this.puffAt = at;
    this.puffStart = now;
  }
  gateOpen(id: string) { return this.gates.has(this.focus + ':' + id); }
  toggle(id: string) {
    const key = this.focus + ':' + id;
    if (this.gates.has(key)) this.gates.delete(key); else this.gates.add(key);
    this.stamp = '!';
  }
  rain(lot: Lot | undefined, patch?: Placement | null): void {
    this.rainAt = lot && patch ? homeAt(lot, patch.at) : null;
    this.rainLines.visible = this.rainAt !== null;
  }
  /** Carve every shape and hand it to the graphics driver while nobody is near, so that a street of homes only has to be put in place. */
  stock(): Promise<void> {
    return this.stocking ??= (async () => {
      const wanted = [...varied.flatMap((kind) => Array.from({ length: variety }, (_, seed) => ({ kind, seed }))), ...single.map((kind) => ({ kind, seed: 0 }))];
      await Promise.all(wanted.map(async ({ kind, seed }) => {
        const shape = await carve({ name: `home/${kind}/${seed}`, args: [91 + seed * 97] });
        if (shape && !this.geometries.has(kind + seed)) this.geometries.set(kind + seed, shape);
      }));
      // Drawn once out of sight, and kept, so that the driver keeps what it made of it.
      const trial = new Group();
      for (const { kind, seed } of wanted) if (this.geometries.has(kind + seed)) trial.add(this.batchOf(kind + seed, this.shape(kind, seed), 1));
      trial.add(this.batchOf('smoke', this.shape('smoke', 0), 1), new Mesh(this.shape('leg', 0), this.baked));
      (trial.children.at(-1) as Mesh).receiveShadow = true;
      signs(trial, [{ lot: LOTS[0]!, name: '', floor: 0, stake: false }]);
      this.sample = trial.children.at(-1) as Mesh;
      await this.stage.prepare(trial);
      for (const mesh of this.pool.values()) this.group.add(mesh);
    })();
  }
  /** Keeps the paint of the name boards alive between two sets of names. */
  private sample: Mesh | null = null;
  /** The mesh for one shape, with room for at least this many. */
  private batchOf(key: string, shape: BufferGeometry, most: number): InstancedMesh {
    const old = this.pool.get(key);
    if (old && old.instanceMatrix.count >= most) return old;
    const smoke = key === 'smoke', mesh = new InstancedMesh(shape, smoke ? this.smokePaint : this.wood, Math.max(8, 2 ** Math.ceil(Math.log2(most))));
    // Every batch has colours, most of them white: one shader for all.
    if (!smoke) { mesh.setColorAt(0, white); (mesh.instanceColor!.array as Float32Array).fill(1); }
    mesh.count = 0;
    mesh.visible = false;
    mesh.receiveShadow = !smoke && key !== 'carrier0';
    mesh.castShadow = !smoke && tier !== 'low' && key !== 'carrier0';
    mesh.frustumCulled = false;
    if (old) { this.group.remove(old); old.dispose(); }
    this.pool.set(key, mesh);
    return mesh;
  }
  private fill(key: string, shape: BufferGeometry, count: number, places?: Float32Array, tints?: Float32Array): InstancedMesh {
    const mesh = this.batchOf(key, shape, count);
    if (mesh.parent !== this.group) this.group.add(mesh);
    for (const [to, from] of [[mesh.instanceMatrix, places], [mesh.instanceColor, tints]] as const) if (to && from) { (to.array as Float32Array).set(from); to.clearUpdateRanges(); to.addUpdateRange(0, from.length); to.needsUpdate = true; }
    mesh.count = count;
    mesh.visible = count > 0;
    return mesh;
  }
  get batches(): number { return this.group.children.filter((c) => c !== this.names && c.visible).length + this.names.children.length; }
  get batchTriangles(): number {
    return this.group.children.reduce((sum, child) => {
      if (child === this.names) return sum + ((this.names.children[0] as Mesh | undefined)?.geometry.index?.count ?? 0) / 3;
      if (child === this.extras) return sum + this.extras.geometry.index!.count / 3;
      const m = child as InstancedMesh;
      if (!m.visible) return sum;
      return sum + (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) * m.count / 3;
    }, 0);
  }
  tick(now: number): void {
    this.now = now;
    tendGrass();
    this.chalk.material.opacity = .79 + .16*Math.sin(now*.004);
    const detail = this.lodges.map(p => this.near(p) ? '1' : '0').join('');
    const district = this.display === lots ? GREENS.map(([x,z])=>Math.hypot(this.stage.focus.x-x,this.stage.focus.z-z)<80?'1':'0').join('') : '';
    const key = district + detail + this.lodges.map(p => p.work ? ':' + workCount(p.work, now) : '').join('');
    if (this.stamp !== key || !key && this.seedLot && !this.group.children.length) { this.stamp = key; this.redraw(); }
    const rain = this.rainAt;
    if (rain) {
      for (let i = 0; i < 6; i++) {
        const t = (now / 480 + i * .217) % 1, x = rain.x + Math.sin(i * 2.4) * .51, z = rain.z + Math.cos(i * 2.4) * .53, y = rain.y + .56 - t * 2.25;
        this.rainPoints.set([x, y, z, x + .024, y + .19, z], i * 6);
      }
      this.rainLines.geometry.getAttribute('position').needsUpdate = true;
    }
    if (this.carriers?.visible) {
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
    for (const {mesh,i,stamp:s} of this.wheels) {
      const a = -now*.0013, dx = Math.sin(a)*.77;
      this.mat.makeRotationY(s.yaw).multiply(this.spin.makeRotationZ(a));
      this.mat.setPosition(s.at.x + dx*Math.cos(s.yaw), s.at.y + .77*(1-Math.cos(a)), s.at.z - dx*Math.sin(s.yaw));
      mesh.setMatrixAt(i,this.mat);
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (!this.smokeMesh) return;
    let i = 0;
    for (const { at, seed } of this.smoke) for (let j = 0; j < 3; j++) {
      const t = (now / 4200 + j / 3 + seed * .14) % 1, s = .10 + t * .39;
      this.mat.makeScale(s, s * .81, s);
      this.mat.setPosition(at.x + t * t * .99, at.y + t * 2.55, at.z + Math.sin(t * 3.4 + seed) * t * .28);
      this.smokeMesh.setMatrixAt(i++, this.mat);
    }
    const t = (now-this.puffStart)/460;
    if (this.puffAt && t >= 0 && t < 1) for (let j=0;j<6;j++) {
      const size = .19*(1-t), a = j*Math.PI/3;
      this.mat.makeScale(size,size,size).setPosition(this.puffAt.x+Math.sin(a)*t,this.puffAt.y+.19+t*.38,this.puffAt.z+Math.cos(a)*t);
      this.smokeMesh.setMatrixAt(i++,this.mat);
    }
    this.smokeMesh.count = i;
    this.smokeMesh.instanceMatrix.needsUpdate = true;
  }
  private near(p: HomePlot): boolean {
    const lot = this.display.get(p.lot);
    return !!lot && (this.detailAll || this.focus === p.owner || Math.hypot(this.stage.focus.x - lot.x, this.stage.focus.z - lot.z) < (tier === 'low' ? 44 : 76));
  }
  private piece(lot: Lot, p: Placement): Stamp {
    const seed = Math.abs(p.at[0] * 13 + p.at[2] * 17 + p.at[1] * 11) % 3;
    return { kind: p.piece, at: homeAt(lot, p.at), yaw: lot.yaw + p.turn * Math.PI / 12,
      scale: new Vector3(1, 1, 1),
      ...(p.paint === undefined ? {} : { color: PAINTS[p.paint] }), seed };
  }
  private roof(lot: Lot, parts: readonly HomePiece[], out: Stamp[]): void {
    for (const {part,width,depth} of roofRuns(parts)) {
      const stamp = this.piece(lot,part);
      stamp.scale.set(.17+.91*width,1+.17*(Math.min(width,depth)-1),.17+.91*depth);
      out.push(stamp);
      if (part.piece==='shingle' && part.at[1]>=12) {
        const forward = new Vector3(Math.sin(stamp.yaw),0,Math.cos(stamp.yaw));
        out.push({...stamp,kind:'bell',at:stamp.at.clone().addScaledVector(forward,stamp.scale.z*1.21),scale:new Vector3(1,1,1)});
      }
    }
  }
  /** What stands there stays until the new street is ready. Another change in the meantime is drawn right after. */
  private redraw(): void {
    if (this.busy) { this.again = true; return; }
    this.busy = true; this.again = false;
    void (this.stocking ?? Promise.resolve()).then(() => sliced(this.rebuild(this.now), true)).finally(() => { this.busy = false; if (this.again) this.redraw(); });
  }
  private *rebuild(now: number): Generator<void> {
    const lights: Lamp[] = [], smoke: { at: Vector3; seed: number }[] = [];
    const ornaments = new Set<string>(), carvings = new Kit();
    const out: Stamp[] = [];
    let carriers = 0;
    const list = [];
    for (const l of this.display.values()) {
      const plot = this.lodges.find(p=>p.lot===l.id), floor = l.floor ?? groundHeight(l.x,l.z);
      if (l.floor === undefined && this.display === lots && !this.detailAll && Math.hypot(GREENS[l.green][0]-this.stage.focus.x,GREENS[l.green][1]-this.stage.focus.z)>80 && plot?.owner !== this.focus && l.id !== this.seedLot) continue;
      out.push({kind:'yard',at:homeAt(l,[0,0,0]),yaw:l.yaw,scale:new Vector3(1,1,1)});
      if (!plot) out.push({kind:'stake',at:homeAt(l,[-3,0,7]),yaw:l.yaw,scale:new Vector3(1,1,1)});
      if (!plot?.hedge) list.push({lot:l,floor,name:plot?.name ?? (this.seedLot === l.id ? this.stakeName : ''),stake:!plot && this.seedLot===l.id});
    }
    yield;
    const titles = JSON.stringify(list), names = this.titles === titles ? null : new Group();
    if (names) { signs(names,list); yield; }
    if (this.display === lots) for (const [x,z] of GREENS) {
      if (Math.hypot(x-this.stage.focus.x,z-this.stage.focus.z)<80) out.push({kind:'green',at:new Vector3(x,groundHeight(x,z),z),yaw:0,scale:new Vector3(1,1,1)});
    }
    for (const plot of this.lodges) {
      const lot = this.display.get(plot.lot);
      if (!lot) continue;
      yield;
      const parts = showPlot(plot, now);
      if (plot.hedge) {
        for (let i = -2; i <= 2; i++) out.push({ kind: 'hedge', at: homeAt(lot, [i * 5, 0, 9]), yaw: lot.yaw, scale: new Vector3(1, 1, 1) });
        continue;
      }
      if (!this.near(plot)) {
        if (parts.length) out.push({ kind: 'far', at: homeAt(lot, [0, 3, 0]), yaw: lot.yaw, scale: new Vector3(2.05, 1.22, 1.91) });
        continue;
      }
      if (plot.work?.agent) carriers++;
      let lamps = 0;
      const pairedWindows = new Set<string>();
      const dry = dryRun(parts,id=>this.gates.has(plot.owner + ':' + id));
      const hearth = parts.some(p => p.piece === 'hearth');
      for (const [n, p] of parts.entries()) {
        if (n % 12 === 11) yield;
        if (ROOFS.includes(p.piece) || pairedWindows.has(p.id)) continue;
        const stamp = this.piece(lot, p);
        if (p.piece === 'amber-window') {
          const [x, y, z] = p.at, side = p.turn % 12 === 6;
          const mate = parts.find(q => q.piece === 'amber-window' && q.turn === p.turn && q.paint === p.paint && !pairedWindows.has(q.id) && q.id !== p.id && q.at[1] === y &&
            (side ? q.at[0] === x && Math.abs(q.at[2] - z) === 4 : q.at[2] === z && Math.abs(q.at[0] - x) === 4));
          if (mate) { pairedWindows.add(mate.id); pairedWindows.add(p.id); stamp.at = homeAt(lot, [(x + mate.at[0]) / 2, y, (z + mate.at[2]) / 2]); stamp.kind = 'bay'; }
        }
        if (p.thing) {
          const key = plot.owner + ':' + p.id, shape = JSON.stringify(p.thing);
          ornaments.add(key);
          let carved = this.carved.get(key);
          if (!carved || carved.shape !== shape) {
            carved?.tree.dispose();
            yield;
            carved = { shape, tree: buildThing(p.thing, { size: .5 }) };
            this.carved.set(key, carved);
            yield;
          }
          carved.tree.group.position.copy(stamp.at).add(new Vector3(0, .08, 0));
          carved.tree.group.rotation.y = stamp.yaw;
          // Lodge carvings stand still. Keep their hand-carved surfaces in one draw.
          carved.tree.group.updateMatrixWorld(true);
          carved.tree.group.traverse(m => { if (m instanceof Mesh) carvings.add(m.geometry,m.matrixWorld); });
          continue;
        }
        if (dry.has(p.id)) {
          if (p.piece === 'wheel') stamp.dry = true;
          else stamp.kind = 'dry';
        }
        if (p.piece === 'pool') for (const [dx,dz,angle] of [[0,2,0],[0,-2,12],[2,0,6],[-2,0,18]]) {
          const [x,y,z] = p.at;
          if (!parts.some(q=>q.piece==='pool' && q.at[0]===x+dx*2 && q.at[1]===y && q.at[2]===z+dz*2)) {
            out.push({kind:'shore',at:homeAt(lot,[x+dx,y,z+dz]),yaw:lot.yaw+angle*Math.PI/12,scale:new Vector3(1,1,1)});
          }
        }
        if (p.piece === 'gate') {
          const open = this.gates.has(plot.owner + ':' + p.id);
          out.push({...stamp,kind:'sluice',at:stamp.at.clone().add(new Vector3(0,open ? .76 : 0,0))});
          if (open) out.push({...stamp,kind:'spill'});
        }
        if (p.piece === 'deck' && p.at[1] > 0) {
          for (const dx of [-1.55, 1.55]) for (const dz of [-1.55, 1.55]) out.push({
            kind: 'leg', at: homeAt(lot, [p.at[0] + dx, p.at[1], p.at[2] + dz]), yaw: lot.yaw, scale: new Vector3(1, p.at[1] / 2, 1),
          });
          for (const [dx, dz, angle] of [[2, 0, 6], [-2, 0, 6], [0, 2, 0], [0, -2, 0]] as const) {
            if (!parts.some(q=>q.at[0]===p.at[0]+dx && q.at[1]===p.at[1] && q.at[2]===p.at[2]+dz) && !parts.some(q => q.piece === 'deck' && q.at[1] === p.at[1] && q.at[0] === p.at[0] + dx * 2 && q.at[2] === p.at[2] + dz * 2)) {
              out.push(this.piece(lot, { id: '', piece: 'low-rail', at: [p.at[0] + dx, p.at[1], p.at[2] + dz], turn: angle }));
            }
          }
        }
        if (p.piece === 'chimney') stamp.at.y += .19;
        out.push(stamp);
        if (p.piece === 'chimney' && hearth && (!p.job?.startsWith('starter-') || parts.some(q => q.id === 'roof-patch'))) smoke.push({ at: stamp.at.clone().add(new Vector3(.12, 1, 0)), seed: stamp.seed ?? 0 });
        if (lamps < 2 && (p.piece === 'round-door' || p.piece === 'amber-window')) {
          lights.push({ x: stamp.at.x + Math.sin(stamp.yaw) * .92, y: stamp.at.y + .92, z: stamp.at.z + Math.cos(stamp.yaw) * .92, radius: 4.6, color: [1.3, .63, .24], phase: 0 });
          lamps++;
        }
        if (p.piece === 'round-door' && p.turn === 0) for (let z = p.at[2] + 2; z < 16; z += 2) {
          const x = p.at[0] * (16 - z) / (16 - p.at[2]) + Math.sin(z) * .24;
          out.push({ kind: 'path', at: homeAt(lot, [x, 0, z]), yaw: lot.yaw, scale: new Vector3(1, 1, 1) });
        }
      }
      yield;
      this.roof(lot, parts, out);
      if (plot.present) out.push(this.piece(lot, plot.present));
    }
    for (const [key, carved] of this.carved) if (!ornaments.has(key)) { carved.tree.dispose(); this.carved.delete(key); }
    const { batches, extras } = yield* this.batch(out, carvings);
    yield;
    // From here on it is all put in place at once.
    for (const l of this.lights) { const i = this.stage.lamps.indexOf(l); if (i !== -1) this.stage.lamps.splice(i, 1); }
    this.stage.lamps.push(...lights);
    this.lights = lights;
    this.smoke = smoke;
    if (names) {
      this.titles = titles;
      for (const m of this.names.children as Mesh<BufferGeometry,MeshBasicMaterial>[]) {
        m.material.map?.dispose(); m.material.dispose(); m.geometry.dispose();
      }
      this.names.clear();
      if (names.children.length) this.names.add(...names.children);

    }
    this.extras?.removeFromParent();
    this.extras?.geometry.dispose();
    this.extras = extras;
    if (extras) this.group.add(extras);
    this.wheels.length = 0;
    for (const mesh of this.pool.values()) { mesh.visible = false; mesh.count = 0; }
    for (const { key, seed, stamps, places, tints } of batches) {
      const mesh = this.fill(key, this.shape(stamps[0]!.kind, seed), stamps.length, places, tints);
      if (stamps[0]!.kind === 'wheel') for (const [i, stamp] of stamps.entries()) if (!stamp.dry) this.wheels.push({ mesh, i, stamp });
    }
    this.carriers = carriers ? this.fill('carrier0', this.shape('carrier', 0), carriers) : null;
    this.smokeMesh = this.lodges.length ? this.fill('smoke', this.shape('smoke', 0), smoke.length * 3 + 6) : null;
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
  private *batch(stamps: Stamp[], k: Kit): Generator<void, { batches: Batch[]; extras: Mesh<BufferGeometry> | null }> {
    // Only when the hands could not carve ahead. Then each shape waits its turn here.
    for (const s of stamps) if (!this.geometries.has(s.kind + 0)) { yield; this.shape(s.kind, 0); }
    yield;
    const batches = new Map<string, Stamp[]>();
    for (const s of stamps) {
      const seed = tier === 'high' ? (s.seed ?? 0) : 0, key = s.kind + seed;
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
    // Reserve three draws for smoke, the carrier and the sign atlas, and two for
    // the picture passes. Bake only the least common still pieces together.
    const limit = 40-3-2;
    if (tier === 'low' && batches.size + Number(k.size>0) > limit) {
      const still = [...batches.entries()].filter(([,list])=>list[0].kind!=='wheel');
      const weight = (list:Stamp[]) => this.shape(list[0].kind,0).attributes.position.count * list.length;
      still.sort((a,b)=>weight(a[1])-weight(b[1]));
      for (const [key,list] of still) {
        if (batches.size < limit) break;
        for (const s of list) {
          yield;
          const base = this.shape(s.kind,0), shape = s.color ? base.clone() : base;
          if (s.color) {
            const attr = shape.attributes.color;
            stain.set(s.color).lerp(white,.54);
            for (let j=0;j<attr.count;j++) attr.setXYZ(j,attr.getX(j)*stain.r,attr.getY(j)*stain.g,attr.getZ(j)*stain.b);
          }
          k.add(shape,this.mat.compose(s.at,this.rot.setFromAxisAngle(upright,s.yaw),s.scale));
          if (shape!==base) shape.dispose();
        }
        batches.delete(key);
      }
    }
    let extras: Mesh<BufferGeometry> | null = null;
    if (k.size) {
      extras = new Mesh(k.build(),this.baked);
      extras.receiveShadow = true;
      yield;
    }
    const filled: Batch[] = [];
    for (const stamps of batches.values()) {
      const first = stamps[0]!, seed = separate && tier === 'high' ? (first.seed ?? 0) : 0;
      const places = new Float32Array(stamps.length * 16), tints = new Float32Array(stamps.length * 3);
      if (!this.geometries.has(first.kind + seed)) { this.shape(first.kind, seed); yield; }
      for (const [i, s] of stamps.entries()) {
        if (i % 60 === 59) yield;
        this.mat.compose(s.at, this.rot.setFromAxisAngle(upright, s.yaw), s.scale).toArray(places, i * 16);
        (s.color ? stain.set(s.color).lerp(white, .54) : white).toArray(tints, i * 3);
      }
      filled.push({ key: first.kind + seed, seed, stamps, places, tints });
      yield;
    }
    return { batches: filled, extras };
  }
}

