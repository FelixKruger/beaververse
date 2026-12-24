// A patch is one small place in the far valley: its landmark, its plants, its lights and where feet may go on it.
// Patches are grown when somebody first comes near, hidden again when they are far behind, and never block a frame.
import type { BufferGeometry, Vector3 } from 'three';
import { Group } from 'three';
import type { Deck, Part, Solid } from '../contract.ts';
import type { Lamp, Stage } from '../engine/stage.ts';
import type { Walk } from '../engine/walk.ts';

export interface Patch {
  id: string;
  /** Where it is and how far it spreads, in metres. */
  x: number; z: number; r: number;
  /** It is drawn while its edge is within this many metres. Landmarks see far (400 and more), ferns do not (60). */
  sight: number;
  /** Feet need these at once, even before it is drawn: they come from the same numbers the server uses. */
  decks?: Deck[];
  solids?: Solid[];
  /** Optional fixed geometry, carved off the main thread during the land pass. */
  carve?(): BufferGeometry;
  /** `yield` often. A bite should stay under four milliseconds on an ordinary phone. */
  build(): Generator<void, Part>;
}

type Held = { patch: Patch; part: Part | null; growing: boolean; shown: boolean };

export class Patches {
  readonly group = new Group();
  private readonly held: Held[];
  private readonly stage: Stage;
  private readonly walk: Walk;
  private busy = false;
  onBite?: (id:string,ms:number)=>void;

  constructor(stage: Stage, walk: Walk, all: readonly Patch[]) {
    this.stage = stage; this.walk = walk;
    this.held = all.map((patch) => ({ patch, part: null, growing: false, shown: false }));
    for (const p of all) walk.add(p.decks, p.solids);
  }

  /** Call every frame with the player's place. Cheap when nothing changes. */
  tick(at: Vector3, dt: number, time: number): void {
    let next: Held | null = null, nearest = Infinity;
    for (const h of this.held) {
      const gap = Math.hypot(at.x - h.patch.x, at.z - h.patch.z) - h.patch.r, seen = gap < h.patch.sight + (h.shown ? 12 : 0);
      if (h.part) { if (seen !== h.shown) this.show(h, seen); if (seen) h.part.tick?.(dt, time); }
      else if (!h.growing && gap < h.patch.sight + 60 && gap < nearest) { nearest = gap; next = h; }
    }
    if (next && !this.busy) void this.grow(next);
  }

  private async grow(h: Held): Promise<void> {
    this.busy = h.growing = true;
    try {
      const it = h.patch.build();
      let r;
      do {
        // Keep headroom for the last small piece, including the first one.
        const start = performance.now();
        do r = it.next(); while (!r.done && performance.now()-start < 1.2);
        this.onBite?.(h.patch.id,performance.now()-start);
        if (!r.done) await new Promise<void>(ok => requestAnimationFrame(() => setTimeout(ok,0)));
      } while (!r.done);
      await this.stage.prepare(r.value.group);
      h.part = r.value;
      this.walk.add(h.part.decks, h.part.solids);
      // Next tick decides whether the player still sees this patch and poses its moving parts.
    } finally { this.busy = false; }
  }

  private show(h: Held, on: boolean): void {
    h.shown = on;
    if (on) this.group.add(h.part!.group); else h.part!.group.removeFromParent();
    if (this.group.parent) this.lights(h.part!.lamps, on);
  }
  /** Leaving for an island takes every lamp of the valley along, and coming back returns them. */
  lit(on: boolean): void { for (const h of this.held) if (h.shown) this.lights(h.part!.lamps, on); }
  private lights(lamps: Lamp[] | undefined, on: boolean): void {
    for (const l of lamps ?? []) { const i = this.stage.lamps.indexOf(l); if (on && i < 0) this.stage.lamps.push(l); else if (!on && i >= 0) this.stage.lamps.splice(i, 1); }
  }
  get growing() { return this.busy; }
}
