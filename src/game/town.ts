// Puts Nearly together, piece by piece, so the first frame can be on screen before the last lamp is hung.
import { buildFlopSteps } from '../town/flop.ts';
import type { FlopClimb } from '../town/flop.ts';
import { Group, Vector3 } from 'three';
import type { Object3D } from 'three';
import { sliced } from '../engine/slices.ts';
import type { Stage } from '../engine/stage.ts';
import { Walk } from '../engine/walk.ts';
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
import { makePlonk } from '../play/plonk.ts';
import { inPond, POND, stumpAt } from '../../shared/pond.ts';
import { CREEK_LEVEL, DAM, groundHeight, inTown, inWorld, RIDE_LENGTH } from '../../shared/plan.ts';
import { wildWater } from '../../shared/wilds.ts';
import type { Wilds } from '../wilds/wilds.ts';

const breath = () => new Promise<void>((ok) => { requestAnimationFrame(() => setTimeout(ok, 0)); });

// Continue on the same two workers as the opening. Give the trunk a hand to itself.
export const TOWN_CUTS: Job[] = [
  { name: 'trunk', args: TRUNK_CELLS, hand: 0 }, { name: 'town-land', args: [] },
  { name: 'plonk', args: [tier === 'high' ? 1 : 0] }, { name: 'elder-west', args: [ELDER_CELL] },
  { name: 'elder-east', args: [ELDER_CELL] }, { name: 'heron', args: [HERON_CELL] },
];

export class Town implements Ground {
  readonly group = new Group();
  readonly walk = new Walk(groundHeight);
  readonly gravity = 1;
  readonly springs = true;
  flop!: FlopClimb;
  readonly flume: ReturnType<typeof buildFlume>;
  plonk!: ReturnType<typeof makePlonk>;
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

  /** Compile first, show after: the frame never waits for a shader. */
  private async place<T extends Part>(part: T): Promise<T> { await this.stage.prepare(part.group); return this.add(part); }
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
      async () => { this.pond = await this.place(await sliced(buildPondSteps())); },
      async () => { this.dam = await this.place(await sliced(buildDamSteps())); },
      // Carve the stairs in slices while the worker is still cutting the land.
      async () => { this.flop = await this.place(await sliced(buildFlopSteps())); },
      async () => { await cut('town-land'); this.wild = await this.place(await sliced(buildWildSteps())); },
      async () => { await cut('plonk'); this.plonk = makePlonk(); await this.stage.prepare(this.plonk.group); },
      async () => { await cut('elder-west', 'elder-east', 'heron'); this.village = await this.place(await sliced(buildVillageSteps())); },
      async () => { await cut('trunk'); this.tree = await this.place(await sliced(buildTreeSteps())); },
      async () => { this.far = await this.place(makeFarIsles([])); await this.place(buildFriends()); await this.place(buildWishSign()); this.floats = this.add(buildFloats((x, z) => this.pond.surface(x, z))); },
    ];
    // Weights are measured desktop build costs (tools/loading.ts), rather than equal-sized pretend steps.
    const weights = [375, 580, 40, 460, 40, 580, 900, 1], total = weights.reduce((a,b)=>a+b,0);
    let complete = 0;
    for (const [i, make] of plan.entries()) {
      await breath();
      const start = performance.now();
      await make();
      performance.measure(`build-${i}`, {start, end:performance.now()});
      complete += weights[i]!; step(complete / total);
    }
    const [x, z] = stumpAt('B');
    this.plonk.group.position.set(x, POND.water + 0.25, z);
    this.group.add(this.plonk.group);
    this.pond.unmirrored.push(...this.parts.filter((p) => p !== this.pond).flatMap((p) => p.unmirrored ?? []));
    this.dam.lake.unmirrored.push(...(this.dam.unmirrored ?? []), ...(this.wild.unmirrored ?? []), this.village.group, this.pond.group);
    this.built = true;
  }

  /** Grow the far valley after the town is open. Until then the road ends where the town does. */
  async outward(): Promise<void> {
    const { Wilds } = await import('../wilds/wilds.ts'), wilds = new Wilds();
    this.group.add(wilds.group);
    await wilds.build(this.stage);
    this.walk.add(wilds.decks, wilds.solids);
    if (this.group.visible) this.stage.lamps.push(...wilds.lamps);
    this.wilds = wilds;
    this.wild.openSouth();
  }

  show(on: boolean): void { this.group.visible = on; if (on) this.wild.land.use(); for (const l of [...this.parts.flatMap((p) => p.lamps ?? []), ...this.wilds?.lamps ?? []]) { const i = this.stage.lamps.indexOf(l); if (on && i < 0) this.stage.lamps.push(l); if (!on && i >= 0) this.stage.lamps.splice(i, 1); } }

  water(x: number, z: number): number | null {
    if (inPond(x, z, -0.05)) return this.pond?.surface(x, z) ?? POND.water;
    const dx = x - DAM.x, dz = z - DAM.z, r = Math.hypot(dx, dz);
    if (r > DAM.outer - 0.2 && Math.abs(Math.atan2(dx, -dz)) < 1.5) return DAM.lake;
    const ground = groundHeight(x, z);
    if (z > 60) return wildWater(x, z, ground);
    return ground < CREEK_LEVEL - 0.12 ? CREEK_LEVEL : null;
  }
  inside(x: number, z: number): boolean {
    const dx = x - DAM.x, dz = z - DAM.z, r = Math.hypot(dx, dz), a = Math.abs(Math.atan2(dx, -dz));
    return (this.wilds?.built ? inWorld(x, z) : inTown(x, z)) || (a < 1.4 && r < 58);
  }

  tick(dt: number, time: number, beat: number): void {
    for (const p of this.parts) p.tick?.(dt, time);
    this.wilds?.tick(dt, time);
    if (this.built) this.pond.update(dt, beat);
  }
  /** One mirror a frame: whichever water is in front of you. */
  mirror(eye: Vector3): void {
    if (!this.built || !this.group.visible) return;
    const { gl, scene, camera } = this.stage;
    if (eye.y > DAM.lake + 0.4) this.dam.lake.drawMirror(gl, scene, camera); else this.pond.drawMirror(gl, scene, camera);
    this.wild.drawWater(gl, scene, camera);
  }
  get unmirrored(): Object3D[] { return this.parts.flatMap((p) => p.unmirrored ?? []); }
  static readonly rideLength = RIDE_LENGTH;
}
