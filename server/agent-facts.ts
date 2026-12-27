// What an agent is told about the place, in facts. Only ids, numbers and the town's own words: nothing in here was ever typed by a stranger.
import { DO, metres, near, noteName } from './agent-kit.ts';
import type { Fields } from './agent-kit.ts';
import { FAR_PLACES, LOTS, SLINGS } from '../shared/far-places.ts';
import { WOODS } from '../shared/log.ts';
import { BELL, DAM, GATE, PLACES, SPOTS, TREE, damPoint, dockPoint } from '../shared/plan.ts';
import type { P3 } from '../shared/plan.ts';
import { POND, SLOTS, facing, inPond, msOf, slotAt, slotBeat, stumpAt } from '../shared/pond.ts';
import { NIGHT, PLONK, RIVER, thingSize } from '../shared/room.ts';
import type { Piece, Room } from '../shared/room.ts';
import type { Mode } from '../shared/protocol.ts';
import { zoneAt } from '../shared/wilds.ts';
import type { ZoneId } from '../shared/wilds.ts';

/** Where somebody stands, or where they nodded off. */
export interface Stand { at: P3; yaw: number; place: string | null; mode: Mode; napping: boolean }

const LANDMARKS: { id: string; what: string; at: P3 }[] = [
  { id: 'stump-A', what: 'the near stump', at: [0, POND.rim, POND.f] }, { id: 'stump-B', what: 'the far stump, where Old Plonk sits', at: [0, POND.rim, -POND.f] },
  { id: 'bell', what: 'the bell over the far stump', at: [BELL.x, BELL.lip, BELL.z] }, { id: 'tree', what: 'the tree, chewed almost through', at: [TREE.x, 0, TREE.z + TREE.flare] },
  { id: 'workshop', what: 'the workshop', at: [PLACES.workshop.x, 0, PLACES.workshop.z] }, { id: 'fire', what: 'the fire', at: [PLACES.fire.x, 0, PLACES.fire.z] }, { id: 'perch', what: 'the perch for companions', at: [PLACES.perch.x, 0, PLACES.perch.z] },
  { id: 'wish-tree', what: 'the wish tree', at: [PLACES.wishTree.x, 0, PLACES.wishTree.z] }, { id: 'footbridge', what: 'the footbridge over the creek', at: [PLACES.footbridge.x, 0, PLACES.footbridge.z] },
  { id: 'nook', what: 'the nook behind the west fall', at: damPoint(PLACES.nook.angle, DAM.foot, PLACES.nook.y) }, { id: 'dock', what: 'the dock, where boats leave for the islands', at: dockPoint() }, { id: 'gate', what: 'the gatehouse, where every ride begins', at: [GATE.x, GATE.y, GATE.z] },
];
/** One line for each part of the valley outside town. */
export const PARTS: Record<ZoneId, { called: string; like: string }> = {
  longgrass: { called: 'Longgrass', like: 'A sunny meadow you can hide in, with the crossroads and four greens for homes.' },
  sogwood: { called: 'Sogwood', like: 'A drowned wood of toadstools as high as houses. They glow, and they bounce.' },
  redleaf: { called: 'Redleaf', like: 'A red forest climbing a hillside in steps.' },
  olddam: { called: 'the Old Dam', like: 'A broken wall three times the size of the one in town, and the empty lake behind it.' },
  whitetooth: { called: 'Whitetooth', like: 'A snow mountain like a leaning front tooth. Slow up, fast down.' },
  windysteps: { called: 'the Windy Steps', like: 'Tall stone pillars in green downs, with columns of rising wind between them.' },
  drop: { called: 'the Drop', like: 'Here the river runs off the edge of the world into cloud.' },
};

const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
/** Which way it is from here. The tree stands north of the pond, and the river runs south. */
export function way(from: readonly [number, number], to: readonly [number, number]): string {
  return WINDS[(Math.round(Math.atan2(to[0] - from[0], from[1] - to[1]) / (Math.PI / 4)) + 8) % 8]!;
}
const flat = (at: P3): [number, number] => [at[0], at[2]];
/** The way a beaver looks: 0 is south, and it turns towards the east. */
export const facingWay = (yaw: number): string => way([0, 0], [Math.sin(yaw), Math.cos(yaw)]);

export function whereIs(at: P3): string {
  for (const s of ['A', 'B'] as const) { const [x, z] = stumpAt(s); if (Math.hypot(at[0] - x, at[2] - z) < 1 && at[1] < 3) return s === 'A' ? 'on the near stump' : 'on the far stump'; }
  if (inPond(at[0], at[2]) && at[1] < 2) return 'in the pond';
  const zone = zoneAt(at[0], at[2]);
  if (zone) {
    const by = farPlaces(at)[0]!, inside = by.metres <= FAR_PLACES.find((p) => p.id === by.id)!.r;
    return `in ${PARTS[zone].called}, ${inside ? `at “${by.name}”` : `${Math.round(by.metres)} m from “${by.name}”, which is ${by.way}`}`;
  }
  const by = LANDMARKS.map((l) => ({ ...l, metres: metres(at, l.at) })).sort((a, b) => a.metres - b.metres)[0]!;
  return by.metres < 5 ? `by ${by.what}` : `${Math.round(by.metres)} m from ${by.what}`;
}
/** The named places of the valley, nearest first. */
export function farPlaces(at: P3): { id: string; name: string; what: string; metres: number; way: string }[] {
  return FAR_PLACES.map((p) => ({ id: p.id, name: p.name, what: p.what, metres: Math.round(Math.hypot(p.x - at[0], p.z - at[2])), way: way(flat(at), [p.x, p.z]) })).sort((a, b) => a.metres - b.metres);
}
/** What somebody outside town would want to know: which part this is, what is near, and which way. */
export function valleyFacts(at: P3): Fields | null {
  const zone = zoneAt(at[0], at[2]), here = flat(at);
  if (!zone) return null;
  const far = (x: number, z: number) => Math.round(Math.hypot(x - at[0], z - at[2]));
  const lot = LOTS.map((l) => ({ id: l.id, metres: far(l.x, l.z), way: way(here, [l.x, l.z]) })).sort((a, b) => a.metres - b.metres)[0]!;
  return {
    part: zone, called: PARTS[zone].called, like: PARTS[zone].like,
    places: farPlaces(at).slice(0, 5),
    town: { metres: far(0, 0), way: way(here, [0, 0]) },
    slings: SLINGS.map((s) => ({ id: s.id, throwsYou: s.label, metres: far(...s.from), way: way(here, s.from) })).filter((s) => s.metres < 80).sort((a, b) => a.metres - b.metres).slice(0, 4),
    ...(lot.metres < 60 ? { nearestPlotForAHome: lot } : {}),
  };
}

export const maker = (by: string, owner: string): string => (by === owner ? 'your person' : by === RIVER ? 'the river' : by === NIGHT ? 'the night shift' : 'someone');
export function slotFacts(room: Room, owner: string, slot: number): Fields {
  const log = room.ledger.world.rim.find((l) => l.slot === slot), beats = { fromA: slotBeat(slot, 'A'), fromB: slotBeat(slot, 'B') };
  if (log) return { what: 'log', slot, note: noteName(log.log), wood: WOODS[log.log.wood], by: maker(log.by, owner), beats };
  const no = room.logRule(owner, slot);
  return { what: 'gap in the ring', slot, beats, soundsWithSlot: facing(slot), yourPersonMayFillIt: no ?? true };
}
export function thingFacts(room: Room, owner: string, piece: Piece): Fields {
  const { wide, tall } = thingSize(piece.thing);
  return { what: piece.spot === PLONK ? 'Old Plonk’s hat' : 'thing', id: piece.id, spot: piece.spot, by: maker(piece.by, owner), makersBefore: piece.rings.length, parts: piece.thing.parts.length, habits: piece.thing.habits.map((h) => `on ${h.on}: ${h.do}`), metresWide: near(wide), metresTall: near(tall), standingForMinutes: Math.max(0, Math.round((room.zero + msOf(room.beat()) - piece.at) / 60_000)) };
}
export function spotFacts(room: Room, owner: string, id: string): Fields | null {
  const spot = SPOTS.find((s) => s.id === id), piece = room.standing(id, owner);
  if (piece) return thingFacts(room, owner, piece);
  return spot ? { what: 'empty spot', spot: id, asks: spot.asks, size: spot.size, ...(spot.hangs ? { hangs: true } : {}) } : null;
}
export function nearby(room: Room, owner: string, stand: Stand): Fields[] {
  const out: Fields[] = [], add = (at: P3, facts: Fields | null) => { if (facts) out.push({ ...facts, metres: metres(stand.at, at) }); };
  // Islands use the same numbers as the town, so only what is in the same place is really near.
  if (stand.place === null) {
    for (const l of LANDMARKS) add(l.at, { what: l.what, id: l.id });
    for (let slot = 0; slot < SLOTS; slot++) { const { x, z } = slotAt(slot); add([x, POND.rim, z], slotFacts(room, owner, slot)); }
    for (const s of SPOTS) add(s.at, spotFacts(room, owner, s.id));
    add([0, POND.rim, -POND.f], spotFacts(room, owner, PLONK));
  }
  for (const { me: other } of room.people.values()) if (other.id !== owner && (other.place ?? null) === stand.place) add(other.at, { what: 'another beaver', id: other.id, doing: other.mode, ...(other.companion ? { hasCompanion: true } : {}) });
  return out.sort((a, b) => (a.metres as number) - (b.metres as number));
}
/** The two logs of a pair always sound together, so the ring is seven moments, not fourteen logs. */
export function ringFacts(room: Room, owner: string): unknown {
  const { rim, ring, full } = room.ledger.world, at = (slot: number) => { const l = rim.find((q) => q.slot === slot); return l ? `${noteName(l.log)}, by ${maker(l.by, owner)}` : 'gap'; };
  return { number: ring, filled: rim.length, of: SLOTS, ...(full !== null ? { goingUp: true } : {}), beats: Array.from({ length: 7 }, (_, i) => ({ fromA: i + 1, fromB: 7 - i, slots: { [i]: at(i), [i + 7]: at(i + 7) } })) };
}
/** Turns what a person's screen calls a thing into facts about it. */
export function pointed(room: Room, owner: string, id: string): Fields {
  const slot = /^(?:log|gap|slot)-?(\d{1,2})$/.exec(id)?.[1], spot = /^spot-(.+)$/.exec(id)?.[1], thing = /^thing-(.+)$/.exec(id)?.[1] ?? id;
  if (slot && Number(slot) < SLOTS) return slotFacts(room, owner, Number(slot));
  if (id === 'plonk') return spotFacts(room, owner, PLONK) ?? { what: 'Old Plonk, who is wooden and has no hat' };
  const piece = Object.keys(room.ledger.world.pieces).map((s) => room.standing(s, owner)).find((q) => q?.id === thing);
  if (piece) return { ...thingFacts(room, owner, piece), more: `To see its parts: ${DO.read}, what "thing", id "${piece.id}".` };
  const place = LANDMARKS.find((l) => l.id === id), far = FAR_PLACES.find((p) => p.id === id);
  return spotFacts(room, owner, spot ?? id) ?? (place ? { what: place.what, id } : far ? { what: far.what, id, name: far.name } : { what: 'something in town', id });
}
