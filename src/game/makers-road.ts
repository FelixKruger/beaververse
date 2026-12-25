// The Makers' Road: the way from the south gate into the valley. Everything somebody has added to the project's files stands along it,
// each on its own stump with its maker's name. A new file in world/things is all it takes to stand here. The next stump is always free.
import { Group, Mesh, Vector3 } from 'three';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import type { Lamp } from '../engine/stage.ts';
import { buildThing } from '../make/build.ts';
import type { ThingView } from '../make/build.ts';
import { CREEK_LEVEL, groundHeight } from '../../shared/plan.ts';
import type { TownThing } from '../../shared/protocol.ts';
import { readThing } from '../../shared/thing.ts';
import { WAYS, wildWater } from '../../shared/wilds.ts';
import { MAKERS as W } from '../ui/words.ts';
import type { Game } from './game.ts';
import type { Interest } from './interest.ts';

const TALL = 0.46, FIRST = 20, EVERY = 7.5, ASIDE = 3.5;
const dry = (x: number, z: number): boolean => [[0, 0], [1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]].every(([a, b]) => { const y = groundHeight(x + a!, z + b!); return y > CREEK_LEVEL + 0.1 && wildWater(x + a!, z + b!, y) === null; });
/** Places for stumps, left and right of the road in turn, as you meet them. */
function* stumps(): Generator<{ x: number; z: number; yaw: number }> {
  const road = WAYS[0]!;
  let walked = 0, next = FIRST, left = true;
  for (let i = 1; i < road.length; i++) {
    const x0 = road[i - 1]![0], z0 = road[i - 1]![1], x1 = road[i]![0], z1 = road[i]![1], long = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / long, uz = (z1 - z0) / long;
    for (; next < walked + long; next += EVERY / 2) { const t = next - walked, s = left ? 1 : -1; left = !left; const x = x0 + ux * t + uz * ASIDE * s, z = z0 + uz * t - ux * ASIDE * s; if (dry(x, z)) yield { x, z, yaw: Math.atan2(-uz * s, ux * s) }; }
    walked += long;
  }
}

export class MakersRoad {
  private readonly g: Game;
  private readonly here: { view: ThingView; thing: TownThing; at: Vector3 }[] = [];
  private free: { at: Vector3; lamp: Lamp } | null = null;
  private readonly wood = new Group();
  constructor(game: Game) { this.g = game; }

  /** Fetched and built a little at a time, once the road is there. */
  async open(): Promise<void> {
    let files: { file: string; by?: string; thing: unknown }[] = [];
    try { files = (await (await fetch('./made.json')).json()) as typeof files; } catch { return; }
    const places = stumps(), kit = new Kit(77);
    const stump = (p: { x: number; z: number; yaw: number }) => { const y = groundHeight(p.x, p.z); kit.at(p.x, y - 0.25, p.z, p.yaw, () => kit.turned([[0.98, 0], [0.86, 0.3], [0.8, TALL + 0.2], [0.76, TALL + 0.25], [0, TALL + 0.25]], { color: '#8f6238', kind: 'bark', vary: 0.1 }, 13)); return new Vector3(p.x, y + TALL, p.z); };
    for (const f of files) {
      const read = readThing(f.thing), p = places.next().value;
      if (!read.ok || !p) continue;
      const view = buildThing(read.thing), at = stump(p);
      view.group.position.copy(at); if (read.thing.parts.every((q) => q.p[1] <= 0.02)) view.group.position.y += view.height;
      view.group.rotation.y = p.yaw; this.g.town.group.add(view.group); this.g.stage.lamps.push(...view.lamps);
      this.here.push({ view, at, thing: { id: 'file-' + f.file, spot: `road:${this.here.length}`, thing: read.thing, by: 'file', mark: 0, at: 0, rings: [], state: 'shown', ...(f.by ? { maker: f.by } : {}) } });
      await new Promise((ok) => setTimeout(ok, 30));
    }
    // One more than there are things. There is a light on it, so that it asks.
    const p = places.next().value;
    if (p) { const at = stump(p), lamp: Lamp = { x: at.x, y: at.y + 1.1, z: at.z, radius: 6, color: [1, 0.72, 0.36], phase: 0 }; this.g.stage.lamps.push(lamp); this.free = { at, lamp }; }
    const mesh = new Mesh(kit.build(), paint()); mesh.castShadow = mesh.receiveShadow = true; this.wood.add(mesh); this.wood.name = 'makers road';
    await this.g.stage.prepare(this.wood); this.g.town.group.add(this.wood);
  }
  standing(): { view: ThingView; thing: TownThing }[] { return this.here; }
  /** Where to stand to look at this one. */
  before(spot: string): { at: [number, number, number]; yaw: number } | null {
    const q = this.here[Number(spot.slice(5))];
    if (!q) return null;
    const a = q.view.group.rotation.y, x = q.at.x + Math.sin(a) * 2.6, z = q.at.z + Math.cos(a) * 2.6;
    return { at: [x, groundHeight(x, z), z], yaw: a + Math.PI };
  }
  tick(dt: number, beat: number): void { const { x, z } = this.g.me.at; for (const q of this.here) if (Math.hypot(q.at.x - x, q.at.z - z) < 40) { q.view.hear('near', beat); q.view.update(dt, beat); } }

  interests(): Interest[] {
    const { me } = this.g;
    if (me.at.z < 40 || me.at.z > 190) return [];
    const out: Interest[] = this.here.map((q): Interest => ({ id: q.thing.id, kind: 'thing', at: q.at, r: 2.7, text: W.tag(q.thing.thing.name, q.thing.maker ?? W.unknown), small: W.file, choices: [{ id: 'how', label: W.watch }], pick: () => this.g.makers.watch(q.thing.id) }));
    if (this.free) out.push({ id: 'free-stump', kind: 'spot', at: this.free.at, r: 2.9, text: W.freeStump, small: W.freeSmall, choices: [{ id: 'make', label: W.make }, { id: 'agent', label: W.withAi }], pick: (c) => { this.g.dismiss(); if (c === 'agent') this.g.open('agent'); else this.g.contributions.act('thing'); } });
    return out;
  }
}
