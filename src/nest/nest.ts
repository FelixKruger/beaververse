// The top of the great tree: the nest, the valley in it, and whoever sits there. See shared/nest.ts for the one idea behind all of it.
import { Group, Mesh, Vector3 } from 'three';
import type { Object3D } from 'three';
import { canopy, canopyGeometry } from '../engine/foliage.ts';
import type { Puff } from '../engine/foliage.ts';
import { rng } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import { tier } from '../engine/quality.ts';
import { sliced } from '../engine/slices.ts';
import type { Lamp, Stage } from '../engine/stage.ts';
import type { Walk } from '../engine/walk.ts';
import type { Town } from '../game/town.ts';
import { asSmall, HOLLOW, NEST, PERCH, PERCH_Y, SCALE, THREAD } from '../../shared/nest.ts';
import type { P3 } from '../../shared/plan.ts';
import type { Deck, Solid } from '../../shared/walk.ts';
import { Nan } from './nan.ts';
import { Sizes } from './sizes.ts';
import { Thread } from './thread.ts';
import { smallLake, weave } from './weave.ts';

/** Where feet can go up here, from the same numbers the server uses. */
const WALKWAY: Deck = { kind: 'ribbon', width: PERCH.to - PERCH.from, points: Array.from({ length: 41 }, (_, i): P3 => { const a = (i / 40) * Math.PI * 2, r = (PERCH.from + PERCH.to) / 2; return [NEST[0] + Math.sin(a) * r, PERCH_Y, NEST[2] + Math.cos(a) * r]; }) };
const HEDGE: Solid = { x: NEST[0], z: NEST[2], r: HOLLOW + 0.02, y0: PERCH_Y - 0.4, y1: PERCH_Y + 0.55 };

export class Nest {
  readonly group = new Group();
  readonly sizes: Sizes;
  readonly lamps: Lamp[] = [];
  /** More than the nest itself: people who stand here right now. */
  guests: () => Object3D[] = () => [];
  /** Things of the game that never belong into the small valley. */
  private: () => (Object3D | null | undefined)[] = () => [];
  readonly nan = new Nan();
  /** The thread as it hangs up here, from the tip of the rod to a pond the size of a coin. */
  readonly line = new Thread(0.0022, 1.35);
  private readonly town: Town;

  constructor(town: Town) {
    this.town = town;
    this.group.name = 'nest';
    const wilds = () => this.town.wilds!.group.children.filter((c) => ['ridges', 'clouds', 'weather'].includes(c.name));
    this.sizes = new Sizes({ skip: () => [...this.outside, ...wilds(), this.group, this.line.mesh, ...this.private()], giants: () => [this.group, this.nan.group, ...this.guests()] });
  }
  private outside: Object3D[] = [];
  feet = new Vector3();

  tick(dt: number): void {
    this.nan.update(dt);
    this.line.a.copy(this.nan.tip);
  }

  async build(stage: Stage, walk: Walk): Promise<void> {
    const mesh = new Mesh(await sliced(weave()), paint({ doubleSided: true }));
    mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'nest';
    this.group.add(mesh, leaves());
    this.group.position.set(...NEST);
    this.line.b.set(...asSmall([THREAD.x, 0.7, THREAD.z]));
    walk.add([WALKWAY], [HEDGE]);
    await stage.prepare(this.group);
    await stage.prepare(this.nan.group);
    stage.lamps.push({ x: NEST[0] - 0.62, y: NEST[1] + 1.0, z: NEST[2] - 2.1, radius: 5, color: [1, 0.62, 0.26], phase: 0.05 });
    this.feet = new Vector3();
    // The small valley ends where the nest begins.
    const edge = HOLLOW * SCALE + 14, far = this.town.group.getObjectByName('far') as Mesh | undefined, lake = this.town.group.getObjectByName('lake') as Mesh | undefined;
    if (far) this.sizes.trim(far, edge);
    if (lake) this.sizes.swap(lake, smallLake(edge - 10));
    this.outside = ['sky'].map((n) => stage.scene.getObjectByName(n)!).filter(Boolean);
  }
}

/** The top of the crown grows up round the nest, so that it is held and not balanced. */
function leaves(): Mesh {
  const rand = rng(77), puffs: Puff[] = [];
  for (let i = 0; i < 17; i++) { const a = (i / 17) * Math.PI * 2 + rand() * 0.2, r = 2.95 + rand() * 0.75, y = -1.25 + rand() * 0.5; puffs.push({ c: [Math.sin(a) * r, y, Math.cos(a) * r], r: 0.85 + rand() * 0.42, squash: 0.8 }); }
  const mesh = canopy(canopyGeometry(puffs, { leaf: 'broad', dark: '#3d5c1c', mid: '#8aa02e', light: '#e6dc58', size: tier === 'low' ? 0.52 : 0.36, density: 1.5, seed: 9 }), 'broad');
  mesh.castShadow = true;
  return mesh;
}
