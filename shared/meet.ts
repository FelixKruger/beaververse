import { FOLK_DECKS, FOLK_SOLIDS } from './folk-map.ts';
import { folkDry, hits } from './folk-nav.ts';
import rain from '../world/isles/rain-goes-home.json' with { type: 'json' };
import room from '../world/isles/room-for-one.json' with { type: 'json' };
import ducks from '../world/isles/no-ducks-here.json' with { type: 'json' };
import { readIsle } from './isle.ts';
import type { Isle } from './isle.ts';
import { makeShape } from './isle-land.ts';
import { inPond } from './pond.ts';
import type { Flop } from './flop.ts';
import { nearestRoad } from './rescue.ts';
import { groundHeight, inTown, inWorld, SPOTS } from './plan.ts';
import type { P3 } from './plan.ts';
import type { Person, ToYou } from './protocol.ts';
import { slopeOf, wildAt } from './slope.ts';
import { waterAt } from './valley.ts';
import { Walk } from './walk.ts';

/** Gestures are room-local and never enter the town's facts. */
export class Gestures {
  private readonly waves = new Map<string, { to: string; at: number }>();
  private readonly slaps = new Map<string, number>();
  private judging: { flop: Flop; until: number; voted: Set<string> } | null = null;

  leave(id: string): void {
    this.waves.delete(id); this.slaps.delete(id);
    for (const [by, wave] of this.waves) if (wave.to === id) this.waves.delete(by);
    if (this.judging?.flop.by === id) this.judging = null;
  }

  wave(by: string, to: string, now: number): ToYou {
    const other = this.waves.get(to), returned = other?.to === by && now - other.at <= 4800;
    if (returned) { this.waves.delete(to); this.waves.delete(by); }
    else this.waves.set(by, { to, at: now });
    return { t: 'meet-wave', by, to, returned };
  }

  slap(me: Person, people: Person[], now: number): ToYou | null {
    const near = people.filter(p => p.id !== me.id && (p.place ?? null) === (me.place ?? null) &&
      Math.hypot(p.at[0] - me.at[0], p.at[1] - me.at[1], p.at[2] - me.at[2]) <= 2.3)
      .find(p => now - (this.slaps.get(p.id) ?? -Infinity) <= 360);
    if (!near) { this.slaps.set(me.id, now); return null; }
    this.slaps.delete(me.id); this.slaps.delete(near.id);
    return { t: 'meet-high', by: me.id, to: near.id, at: me.at.map((v, i) => (v + near.at[i]!) / 2) as P3 };
  }

  onBank(p: Person): boolean {
    const [x, y, z] = p.at;
    return !p.place && y >= -0.4 && y < 2.8 && Math.hypot(x, z) < 13 &&
      !['air', 'ride', 'swim', 'flail', 'flop'].includes(p.mode) && (!inPond(x, z) || y > 0.8);
  }

  flop(flop: Flop, now: number): ToYou {
    const until = now + 2600;
    this.judging = { flop, until, voted: new Set() };
    return { t: 'meet-judge', flop: flop.id, until };
  }

  card(p: Person, flop: unknown, n: unknown, now: number): ToYou | null {
    const j = this.judging;
    if (!j || j.flop.id !== flop || p.id === j.flop.by || j.until <= now || !this.onBank(p) ||
      typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 10 || j.voted.has(p.id)) return null;
    j.voted.add(p.id);
    return { t: 'meet-card', by: p.id, diver: j.flop.by, flop: j.flop.id, n };
  }
}

export { readHidden } from './small.ts';

export interface BeaverReport { at: number; by: string; id: string; room: string }
export const REPORTS_KEY = 'meet:reports';
type ReportStore = { privateGet?(key: string): string | null; privateSet?(key: string, value: string): void };
export function beaverReports(store: ReportStore): BeaverReport[] {
  const raw = store.privateGet?.(REPORTS_KEY);
  return raw ? JSON.parse(raw) as BeaverReport[] : [];
}
export function keepBeaverReport(store: ReportStore, report: BeaverReport): boolean {
  if (!store.privateSet) return false;
  const list = beaverReports(store);
  if (!list.some(r => r.by === report.by && r.id === report.id)) store.privateSet(REPORTS_KEY, JSON.stringify([...list.slice(-999), report]));
  return true;
}

/** Neither who asked nor who was meant stays on the list once they are forgotten. */
export function forgetReports(store: ReportStore, person: string): void {
  const list = beaverReports(store), left = list.filter(r => r.by !== person && r.id !== person);
  if (left.length !== list.length) store.privateSet?.(REPORTS_KEY, JSON.stringify(left));
}

const lake = new Map([['rain-goes-home', readIsle(rain)], ['room-for-one', readIsle(room)], ['no-ducks-here', readIsle(ducks)]]);
export const townIsle = (id: string): Isle | null => lake.get(id) ?? null;

const walk = new Walk(groundHeight);
walk.add(FOLK_DECKS, FOLK_SOLIDS);

export const islandDoor = (door: Isle['door'], own: boolean, friends: boolean): boolean =>
  own || door === 'open' || (door === 'link' && friends);

/** Out in the valley: dry, level enough to stand on, and beside them. Somebody in the air or in the river is waited for on the nearest road. */
function landingOutside(person: Pick<Person, 'at' | 'yaw'>, clear: (x: number, y: number, z: number) => boolean): { at: P3; yaw: number } {
  let [px, py, pz] = person.at;
  const flatHere = (x: number, z: number) => inWorld(x, z) && waterAt(x, z) === null && slopeOf(groundHeight, x, z).s < 0.62;
  if (py - groundHeight(px, pz) > 3 || waterAt(px, pz) !== null) [px, py, pz] = nearestRoad(px, pz).at;
  for (const radius of [1.75, 2.6, 3.7, 5.2, 7.5]) for (let i = 0; i < 12; i++) {
    const a = person.yaw + (Math.PI * 2 * i) / 12, x = px + Math.sin(a) * radius, z = pz + Math.cos(a) * radius, y = groundHeight(x, z);
    if (Math.abs(y - py) < 3.5 && flatHere(x, z) && clear(x, y, z)) return { at: [x, y, z], yaw: Math.atan2(px - x, pz - z) };
  }
  const road = nearestRoad(px, pz);
  return { at: road.at, yaw: Math.atan2(px - road.at[0], pz - road.at[2]) };
}

export function landingBeside(person: Pick<Person, 'at' | 'yaw'>, occupied: P3[], isle: Isle | null): { at: P3; yaw: number } | null {
  const [px, py, pz] = person.at, shape = isle ? makeShape(isle) : null;
  const clear = (x: number, y: number, z: number) => !occupied.some(([ox, oy, oz]) =>
    Math.abs(y - oy) < 1.25 && Math.hypot(x - ox, z - oz) < 1.05);
  if (!isle && wildAt(px, pz)) return landingOutside(person, clear);
  for (const radius of [1.75, 2.6, 3.7, 5.2]) for (let i = 0; i < 12; i++) {
    const a = person.yaw + Math.PI * 2 * i / 12;
    const x = px + Math.sin(a) * radius, z = pz + Math.cos(a) * radius;
    const y = shape ? shape.height(x, z) : walk.floor(x, z, py).y;
    const dry = isle && shape ? y > Math.max(isle.water.level, shape.pool(x, z) ?? -Infinity) + 0.08 &&
      !isle.things.some(p => Math.hypot(p.at[0] - x, p.at[2] - z) < Math.max(0.8, p.size + 0.4))
      : inTown(x, z) && folkDry(x, y, z) &&
        !FOLK_SOLIDS.some(s => hits(s, x, y, z, 0.55) || hits(s, x, y + 0.7, z, 0.55)) &&
        !SPOTS.some(s => Math.abs(s.at[1] - y) < 2 && Math.hypot(s.at[0] - x, s.at[2] - z) < s.size * 0.6 + 0.4);
    if (!dry || Math.abs(y - py) > 3.5 || !clear(x, y, z)) continue;
    return { at: [x, y, z], yaw: Math.atan2(px - x, pz - z) };
  }
  return null;
}
