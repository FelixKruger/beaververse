// The Makers' Road: the way from the south gate into the valley. Everything somebody has added to the project's files stands along it,
// each on its own stump with its maker's name. A new file in world/things is all it takes to stand here. The next stump is always free.
import { Group, Mesh, Vector3 } from 'three';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import type { Lamp } from '../engine/stage.ts';
import { buildThing } from '../make/build.ts';
import type { ThingView } from '../make/build.ts';
import { groundHeight, onRoad, SPOTS, STUMP, stumps } from '../../shared/plan.ts';
import type { Stump } from '../../shared/plan.ts';
import type { TownThing } from '../../shared/protocol.ts';
import { readThing } from '../../shared/thing.ts';
import { MAKERS as W } from '../ui/words.ts';
import type { Game } from './game.ts';
import type { Interest } from './interest.ts';

const POST = { color: '#7b5236', kind: 'wood' } as const;
export class MakersRoad {
  private readonly g: Game;
  private readonly here: { view: ThingView; thing: TownThing; at: Vector3 }[] = [];
  /** The next free place has a light on it, so that it asks. */
  private readonly lamp: Lamp = { x: 0, y: -999, z: 0, radius: 6, color: [1, 0.72, 0.36], phase: 0 };
  private readonly wood = new Group();
  constructor(game: Game) { this.g = game; }

  /** Fetched and built a little at a time, once the road is there. */
  async open(): Promise<void> {
    let files: { file: string; by?: string; ai?: string; thing: unknown }[] = [];
    try { files = (await (await fetch('./made.json')).json()) as typeof files; } catch { return; }
    const all = [...stumps()], places = all.filter((s) => s.left)[Symbol.iterator](), kit = new Kit(77);
    const stump = (p: Stump) => { const y = groundHeight(p.x, p.z); kit.at(p.x, y - 0.25, p.z, p.yaw, () => kit.turned([[0.98, 0], [0.86, 0.3], [0.8, STUMP.tall + 0.2], [0.76, STUMP.tall + 0.25], [0, STUMP.tall + 0.25]], { color: '#8f6238', kind: 'bark', vary: 0.1 }, 13)); return new Vector3(p.x, y + STUMP.tall, p.z); };
    for (const f of files) {
      const read = readThing(f.thing), p = places.next().value;
      if (!read.ok || !p) continue;
      const view = buildThing(read.thing), at = stump(p);
      view.group.position.copy(at); 
      // Something that hangs gets a hook to hang from.
      if (read.thing.parts.every((q) => q.p[1] <= 0.02)) { const up = 0.12 - view.low; view.group.position.y += up; kit.at(at.x, at.y, at.z, p.yaw, () => { kit.log([0, -0.1, -0.64], [0, up + 0.2, -0.6], 0.06, 0.045, POST, 7); kit.log([0, up + 0.13, -0.68], [0, up + 0.05, 0.1], 0.045, 0.028, POST, 6); }); }
      view.group.rotation.y = p.yaw; this.g.town.group.add(view.group); this.g.stage.lamps.push(...view.lamps);
      this.here.push({ view, at, thing: { id: 'file-' + f.file, spot: `road:${this.here.length}`, thing: read.thing, by: 'file', mark: 0, at: 0, rings: [], state: 'shown', ...(f.by ? { maker: f.by } : {}), ...(f.ai ? { how: 'ai' as const, ai: f.ai } : {}) } });
      await new Promise((ok) => setTimeout(ok, 30));
    }
    // On the other side, one for each place that people build on in the world itself.
    for (const s of all.filter((q) => !q.left).slice(0, STUMP.people)) stump(s);
    this.g.stage.lamps.push(this.lamp);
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
  /** The first free place for people, if there is one. */
  next(): (typeof SPOTS)[number] | null { return SPOTS.find((s) => onRoad(s.id) && this.g.contributions.data.empty.includes(s.id)) ?? null; }
  tick(dt: number, beat: number): void { const n = this.next(); if (n) { this.lamp.x = n.at[0]; this.lamp.y = n.at[1] + 1.1; this.lamp.z = n.at[2]; } else this.lamp.y = -999; const { x, z } = this.g.me.at; for (const q of this.here) if (Math.hypot(q.at.x - x, q.at.z - z) < 40) { q.view.hear('near', beat); q.view.update(dt, beat); } }

  interests(): Interest[] {
    const { me } = this.g;
    if (me.at.z < 40 || me.at.z > 190) return [];
    const out: Interest[] = this.here.map((q): Interest => ({ id: q.thing.id, kind: 'thing', at: q.at, r: 2.7, text: W.tag(q.thing.thing.name, q.thing.maker ?? W.unknown), small: W.file, choices: [{ id: 'how', label: W.watch }], pick: () => this.g.makers.watch(q.thing.id) }));
    return out;
  }
}
