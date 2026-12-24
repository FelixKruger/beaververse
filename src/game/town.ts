// Puts Nearly together, piece by piece, so the first frame can be on screen before the last lamp is hung.
import { buildFlopSteps } from '../town/flop.ts';
import type { FlopClimb } from '../town/flop.ts';
import { Box3, Frustum, Group, Matrix4, Vector3 } from 'three';
import type { Object3D } from 'three';
import { U } from '../engine/uniforms.ts';
import { valleyMaps } from '../engine/land.ts';
import { inTurn, sliced } from '../engine/slices.ts';

import type { Stage } from '../engine/stage.ts';
import { HillWalk } from '../wilds/hill/ride.ts';
import type { WalkingHill } from '../wilds/hill/hill.ts';
import type { Part } from '../contract.ts';
import type { Ground } from '../play/me.ts';
import { buildFlume } from '../town/flume.ts';
import { buildTreeSteps, buildTree, TRUNK_CELLS } from '../town/almost.ts';
import { carveAhead, type Job } from '../engine/ready.ts';
import { tier } from '../engine/quality.ts';
import { buildDamSteps, buildDam } from '../town/dam.ts';
import { buildFriends } from '../town/friends.ts';
import { buildFloats } from '../town/floats.ts';
import { buildWishSign } from '../town/wish-sign.ts';
import { buildVillageSteps, buildVillage, ELDER_CELL, HERON_CELL } from '../town/village.ts';
import { buildWildSteps, buildWild } from '../town/wild.ts';
import { buildPondSteps, buildPond } from '../town/pond.ts';
import { makeFarIsles } from '../isle/far.ts';
import { plonkSteps } from '../play/plonk.ts';
import { inPond, POND, stumpAt } from '../../shared/pond.ts';
import { CREEK_LEVEL, DAM, groundHeight, inTown, inWorld, RIDE_LENGTH } from '../../shared/plan.ts';
import { VALLEY } from '../../shared/valley.ts';
import { wildWater } from '../../shared/wilds.ts';
import type { Wilds } from '../wilds/wilds.ts';
import type { Slings } from '../wilds/slings.ts';
import type { Wind } from '../wilds/wind.ts';
import type { Nest } from '../nest/nest.ts';


// Continue on the same two workers as the opening. Give the trunk a hand to itself.
export const TOWN_CUTS: Job[] = [
  { name: 'trunk', args: TRUNK_CELLS, hand: 0 }, { name: 'town-land', args: [] },
  { name: 'plonk', args: [tier === 'high' ? 1 : 0] }, { name: 'elder-west', args: [ELDER_CELL] },
  { name: 'elder-east', args: [ELDER_CELL] }, { name: 'heron', args: [HERON_CELL] },
];

const lakeArc = Array.from({length: 16}, (_, i) => {
  const box = new Box3();
  for (const r of [44, 96]) for (const a of [(i-8)*0.2, (i-7)*0.2]) box.expandByPoint(new Vector3(Math.sin(a)*r, DAM.lake, DAM.z-Math.cos(a)*r));
  return box;
});

export class Town implements Ground {
  readonly group = new Group();
  readonly walk = new HillWalk();
  hill?: WalkingHill;
  readonly gravity = 1;
  readonly springs = true;
  readonly out = VALLEY;
  flop!: FlopClimb;
  readonly flume: ReturnType<typeof buildFlume>;
  plonk!: ReturnType<typeof import('../play/plonk.ts').makePlonk>;
  tree!: ReturnType<typeof buildTree>;
  dam!: ReturnType<typeof buildDam>;
  village!: ReturnType<typeof buildVillage>;
  wild!: ReturnType<typeof buildWild>;
  pond!: ReturnType<typeof buildPond>;
  far!: ReturnType<typeof makeFarIsles>;
  floats!: ReturnType<typeof buildFloats>;
  built = false;
  /** The far valley, once it has been fetched and grown. */
  wilds: Wilds | null = null;
  private readonly close = new Group();
  slings: Slings | null = null;
  wind: Wind | null = null;
  /** The nest in the treetop, with the valley in it. */
  nest: Nest | null = null;
  private grew!: () => void;
  /** Settled once the valley can be walked in. */
  readonly grown = new Promise<void>((ok) => { this.grew = ok; });
  private readonly parts: Part[] = [];
  private readonly stage: Stage;
  private readonly carved: ReturnType<typeof carveAhead>;

  constructor(stage: Stage, flume = buildFlume(), carved = carveAhead(TOWN_CUTS)) {
    this.carved = carved;
    this.flume = flume;
    this.stage = stage;
    stage.scene.add(this.group);
    this.add(this.flume);
  }

  private readonly placing: Promise<void>[] = [];
  /** Compile first, show after: the frame never waits for a shader. Nobody sees the town from behind the gate, so the next part is begun meanwhile. */
  private place<T extends Part>(part: T): T {
    part.group.visible = false;
    this.placing.push(this.stage.prepare(part.group));
    return this.add(part);
  }
  private add<T extends Part>(part: T): T {
    this.parts.push(part);
    this.group.add(part.group);
    this.walk.add(part.decks, part.solids);
    if (part.lamps) this.stage.lamps.push(...part.lamps);
    return part;
  }

  /** Build the rest, giving the page a frame between pieces. `step` runs 0 to 1. */
  async build(step: (done: number) => void): Promise<void> {
    const cut = (...names: string[]) => Promise.all(names.map((n) => this.carved.get(n)));
    const plan: (() => Promise<void>)[] = [
      async () => { this.pond = this.place(await sliced(buildPondSteps())); },
      async () => { this.dam = this.place(await sliced(buildDamSteps())); },
      // Carve the stairs in slices while the worker is still cutting the land.
      async () => { this.flop = this.place(await sliced(buildFlopSteps())); },
      async () => { await cut('town-land'); this.wild = this.place(await sliced(buildWildSteps())); },
      async () => { await cut('plonk'); this.plonk = await sliced(plonkSteps()); this.placing.push(this.stage.prepare(this.plonk.group)); },
      async () => { await cut('elder-west', 'elder-east', 'heron'); this.village = this.place(await sliced(buildVillageSteps())); },
      async () => { await cut('trunk'); this.tree = this.place(await sliced(buildTreeSteps())); },
      async () => { this.far = this.place(makeFarIsles([])); this.place(buildFriends()); this.place(buildWishSign()); this.floats = this.add(buildFloats((x, z) => this.pond.surface(x, z))); },
    ];
    // Weights are measured desktop build costs (tools/loading.ts), rather than equal-sized pretend steps.
    const weights = [375, 580, 40, 460, 40, 580, 900, 1], total = weights.reduce((a,b)=>a+b,0);
    let complete = 0;
    for (const [i, make] of plan.entries()) {
      const start = performance.now();
      await inTurn(() => undefined);
      await make();
      performance.measure(`build-${i}`, {start, end:performance.now()});
      complete += weights[i]!; step(complete / total);
    }
    await Promise.all(this.placing);
    const [x, z] = stumpAt('B');
    this.plonk.group.position.set(x, POND.water + 0.25, z);
    this.group.add(this.plonk.group);
    this.pond.unmirrored.push(...this.parts.filter((p) => p !== this.pond).flatMap((p) => p.unmirrored ?? []));
    this.dam.lake.unmirrored.push(...(this.dam.unmirrored ?? []), ...(this.wild.unmirrored ?? []), this.village.group, this.pond.group);
    for (const p of this.parts) p.group.visible = true;
    this.built = true;
  }

  /** Grow the far valley after the town is open. Until then the road ends where the town does. */
  async outward(): Promise<void> {
    const [{ Wilds }, { Slings }, { Wind }] = await Promise.all([import('../wilds/wilds.ts'), import('../wilds/slings.ts'), import('../wilds/wind.ts')]), wilds = new Wilds();
    this.close.add(...this.group.children);
    this.group.add(this.close, this.wild.grass, this.wild.land.mesh);
    this.pond.unmirrored.push(wilds.group);
    this.dam.lake.unmirrored.push(wilds.group);
    await wilds.build(this.stage, this.walk);
    this.group.add(wilds.group);
    // The trees that throw you, and the wind that carries you.
    const start = performance.now(), slings = await sliced(Slings.grow());
    performance.measure('build-slings', { start, end: performance.now() });
    const wind = await inTurn(() => new Wind());

    for (const g of [slings.group, wind.group]) { await this.stage.prepare(g); this.group.add(g); }
    this.walk.add([], slings.solids);
    this.slings = slings; this.wind = wind;
    const { growHill } = await import('../wilds/hill/hill.ts');
    const hill = await growHill();
    await hill.prepare(this.stage);
    wilds.group.add(hill.group);
    this.hill = hill;
    this.wilds = wilds;
    valleyMaps.uValley.value = this.group.visible;
    this.wild.openSouth();
    const { Nest } = await import('../nest/nest.ts'), nest = new Nest(this);
    await nest.build(this.stage, this.walk);
    this.group.add(nest.group, nest.nan.group, nest.line.mesh);
    this.stage.picture.also = (gl, scene, camera) => { if (this.group.visible) nest.sizes.draw(gl, scene, camera); };
    this.nest = nest;
    this.grew();
  }

  show(on: boolean): void {
    if (!on) {
      U.uAurora.value = U.uFog.value.y = 0;
      U.uWind.value.z = .5;
      this.stage.picture.grade.saturation = 1.12;
    }
    this.group.visible = on; valleyMaps.uValley.value = on && !!this.wilds; this.wilds?.patches.lit(on); if (on) this.wild.land.use(); for (const l of this.parts.flatMap((p) => p.lamps ?? [])) { const i = this.stage.lamps.indexOf(l); if (on && i < 0) this.stage.lamps.push(l); if (!on && i >= 0) this.stage.lamps.splice(i, 1); } }

  /** Set by whoever plays at the nest. */
  breath?: (x: number, z: number) => number;
  water(x: number, z: number): number | null {
    if (inPond(x, z, -0.05)) return this.pond?.surface(x, z) ?? POND.water;
    const dx = x - DAM.x, dz = z - DAM.z, r = Math.hypot(dx, dz);
    if (r > DAM.outer - 0.2 && Math.abs(Math.atan2(dx, -dz)) < 1.5) return DAM.lake;
    const ground = groundHeight(x, z);
    if (z > 60) return wildWater(x, z, ground, this.wilds?.lakeFill);
    return ground < CREEK_LEVEL - 0.12 ? CREEK_LEVEL : null;
  }
  inside(x: number, z: number): boolean {
    const dx = x - DAM.x, dz = z - DAM.z, r = Math.hypot(dx, dz), a = Math.abs(Math.atan2(dx, -dz));
    return (this.wilds?.built ? inWorld(x, z) : inTown(x, z)) || (a < 1.4 && r < 58);
  }

  tick(dt: number, time: number, beat: number): void {
    const f = this.stage.focus;
    const near = !this.wilds || f.x * f.x + f.z * f.z < 185 * 185;
    // Even invisible objects get their matrices updated. Detach the sleeping town as one piece.
    if (this.wilds && near !== !!this.close.parent) {
      if (near) this.group.add(this.close);
      else this.close.removeFromParent();
    }
    if (near) for (const p of this.parts) p.tick?.(dt, time);
    if (this.group.visible) { this.wilds?.tick(this.stage.focus, dt, time); this.nest?.tick(dt); }
    if (this.built && near) this.pond.update(dt, beat);
  }
  /** One mirror a frame: whichever water is in front of you. */
  mirror(eye: Vector3): void {
    if (!this.built || !this.group.visible || eye.lengthSq() > 10000) return;
    const { gl, scene, camera } = this.stage;
    if (eye.y > DAM.lake + 0.4 && this.lakeInView()) this.dam.lake.drawMirror(gl, scene, camera);
    else this.pond.drawMirror(gl, scene, camera);
    this.wild.drawWater(gl, scene, camera);
  }
  private lakeInView(): boolean {
    const c = this.stage.camera;
    const view = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
    // Only the nearby arc can contain reflections. The distant lake reflects the sky.
    return lakeArc.some(box => view.intersectsBox(box));
  }
  get unmirrored(): Object3D[] { return this.parts.flatMap((p) => p.unmirrored ?? []); }
  static readonly rideLength = RIDE_LENGTH;
}
