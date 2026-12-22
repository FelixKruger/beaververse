import { gate, readWish, spotCalled } from '../shared/gates.ts';
import { NIGHT, isUp, newId, pieceById } from '../shared/room.ts';
import type { Ledger, Piece } from '../shared/room.ts';
import { PAWS_TO_BUILD } from '../shared/ruling.ts';
import { isNightPiece, madeAtNight } from './architect.ts';

export function nightStanding(ledger: Ledger): Piece[] {
  return Object.values(ledger.world.pieces).flatMap(versions => versions.findLast(p => p.room === null && isUp(ledger.world, p)) ?? []);
}
export function builtFor(ledger: Ledger, wish: string): Piece | null {
  const { world } = ledger;
  for (const r of world.rulings.slice().reverse()) {
    if (r.reason !== 'built' || r.wish !== wish) continue;
    const p = pieceById(world, r.id);
    if (isNightPiece(p) && isUp(world, p)) return p;
  }
  return null;
}
export function nightWaiting(ledger: Ledger) {
  const w = ledger.world, builders = new Map<string, string>();
  const small = w.wishes.filter(q => q.room === null && q.offered && q.sharing === 'small' && q.state === 'waiting');
  return small.flatMap(q => {
    const screened = readWish(q.text);
    if (!screened.ok) return [];
    if (!builders.has(q.by)) builders.set(q.by, newId('b'));
    return [{ id: q.id, spot: q.spot, at: q.at, text: screened.text, open: true, by: builders.get(q.by)!, priority: (q.votes?.length ?? 0) >= PAWS_TO_BUILD }];
  });
}
export function placeAtNight(ledger: Ledger, spot: string, raw: unknown, wishId: string, at: number, publicOnly: boolean): string | null {
  ledger.catchUp();
  const w = ledger.world, wish = w.wishes.find(q => q.id === wishId && q.room === null);
  if (!wish || !readWish(wish.text).ok || (publicOnly && (!wish.offered || wish.sharing !== 'small'))) return null;
  const built = builtFor(ledger, wish.id);
  if (built) return built.spot === spot ? built.id : null;
  if (!['waiting', 'building'].includes(wish.state)) return null;
  const place = spotCalled(spot), up = nightStanding(ledger);
  if (!place || up.some(p => p.spot === spot)) return null;
  const result = gate(raw, place, up.map(p => p.thing));
  if (!result.thing || result.why.length) return null;
  const thing = result.thing;
  const pieceId = newId('t');
  ledger.record({ k: 'piece', at, ruling: madeAtNight(pieceId, at, wish.id), piece: {
    id: pieceId, spot, thing, by: NIGHT, mark: 0, at,
    rings: [{ by: wish.by, mark: w.people[wish.by]?.mark ?? 0 }], state: 'shown', room: null,
  } });
  return pieceId;
}
