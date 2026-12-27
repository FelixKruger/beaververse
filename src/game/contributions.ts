import { Vector3 } from 'three';
import { onRoad, SPOTS, PLACES } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import { slotAt } from '../../shared/pond.ts';
import { sketchSpot, themeCalled } from '../../shared/together.ts';
import type { ContributionsData } from '../ui/contributions.ts';
import { BUILD, MAKERS, PANEL, TOGETHER } from '../ui/words.ts';
import type { Game } from './game.ts';
import type { Interest } from './interest.ts';

export class Contributions {
  data: ContributionsData = { entries: [], empty: [] };
  private readonly game: Game;
  constructor(game: Game) { this.game = game; }

  receive(data: ContributionsData): void { this.data = { ...this.data, entries: data.entries, empty: data.empty }; }

  arrived(): void { /* The little light says it, once you stand still: see makers.ts. */ }

  board(): Interest {
    return { id: 'build-board', kind: 'sign', at: new Vector3(PLACES.sign.x, 0, PLACES.sign.z), r: 4,
      text: MAKERS.board, small: MAKERS.boardSmall, choices: [{ id: 'open', label: PANEL.build }], pick: () => this.game.open('build') };
  }

  private async at([x, y, z]: P3): Promise<void> {
    const g = this.game;
    if (g.sailing.where) await g.sailing.home();
    g.open(null);
    const [sx, sz] = g.town.walk.slide(x, z, y);
    g.me.place(sx, g.town.walk.floor(sx, sz, y, 0.55).y, sz, Math.PI);
    g.eye.yaw = Math.PI; g.eye.cut(); g.landed();
  }

  act(what: string, id?: string): void {
    const g = this.game;
    if (what === 'thing' || what === 'together') {
      const spot = what === 'together' ? sketchSpot(this.data.empty) : this.data.empty.find(onRoad) ?? this.data.empty[0];
      const place = SPOTS.find((s) => s.id === spot);
      if (spot && place && Math.hypot(place.at[0] - g.me.at.x, place.at[2] - g.me.at.z) > 9 && !place.hangs) { g.open(null); void this.at([place.at[0] + Math.sin(place.yaw) * 2.7, place.at[1], place.at[2] + Math.cos(place.yaw) * 2.7]).then(() => { g.me.yaw = place.yaw + Math.PI; g.eye.yaw = g.me.yaw; g.eye.cut(); g.making.start('thing', '', spot); }); }
      else if (spot) { g.open(null); g.making.start('thing', '', spot); }
      else g.ui.line(what === 'together' ? TOGETHER.full : BUILD.openSpot, 6);
    } else if (what === 'watch' && id) { g.open(null); g.makers.visit(id); }
    else if (what === 'home') { g.open(null); g.homes.visit(); }
    else if (what === 'isle') g.sailing.ask('start');
    else if (what === 'agent') g.open('agent');
    else if (what === 'wish') g.open('wishes');
    else if (what === 'log') {
      if (!g.gaps().some(q => q.ok)) { g.ui.line(BUILD.logFull, 5); return; }
      void this.at([-3.5, 0, 11.6]).then(() => g.startChew(2));
    } else if (what === 'landing') void this.at([-2.6, 0, 12.4]);
    else if (what === 'undo' && id) g.link.send({ t: 'undo', id });
    else if (what === 'go' && id) {
      if (id.startsWith('isle:')) { void g.sailing.sail(id.slice(5)); return; }
      if (id.startsWith('log:')) { const slot = slotAt(Number(id.slice(4))); void this.at([slot.x * 1.21, 0, slot.z * 1.21]); return; }
      if (id === 'tree') { void this.at([5.6, 0, -14.3]); return; }
      if (id === 'wishes') { void this.at([PLACES.wishTree.x - 1.6, 0, PLACES.wishTree.z]).then(() => g.open('wishes')); return; }
      const spot = SPOTS.find(s => s.id === id.slice(5));
      if (spot) void this.at([spot.at[0] + Math.sin(spot.yaw) * 1.65, spot.hangs ? 0 : spot.at[1], spot.at[2] + Math.cos(spot.yaw) * 1.65]);
    }
  }
}
