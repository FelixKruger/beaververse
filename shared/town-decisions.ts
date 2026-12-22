import type { News, Wish } from './protocol.ts';
import type { KeptWish, Piece, World } from './room.ts';
import type { Ruling } from './ruling.ts';

export const openWish = (w: KeptWish): boolean => w.room === null && !!w.offered && (w.sharing === 'small' || w.sharing === 'bigger');
export function wishFor(wish: KeptWish, person: string, friends: string | null): Wish {
  const { id, spot, at, state, text, by, note } = wish;
  const mine = by === person, withFriends = friends !== null && wish.room === friends;
  const open = friends === null && openWish(wish);
  return {
    id, spot, at, state, text: open || mine || withFriends ? text : '', by: mine || withFriends ? by : '',
    ...(mine && note ? { note } : {}),
    ...(open ? { public: true, paws: wish.votes?.length ?? 0, backed: wish.votes?.some(v => v.by === person) ?? false } : {}),
  };
}

export type RulingNews = (to: string, note: News & { about?: string }) => void;
/** The ruling and its effect are replayed from a single durable fact. */
export function keepRuling(world: World, r: Ruling, piece: Piece | null, tell: RulingNews): void {
  world.rulings.push(r);
  // Old decisions fade from the book, never the things they were about.
  if (world.rulings.length > 6000) world.rulings.splice(0, 1000);
  if (r.target === 'piece' && piece) {
    const { id, by, thing } = piece;
    if (r.choice === 'yes') { piece.state = 'shown'; world.verdicts[id] = 'cleared'; }
    if (r.choice === 'no') world.verdicts[id] = 'hidden';
    if (r.choice === 'restore' && r.pieceBefore) {
      piece.state = r.pieceBefore.state;
      if (r.pieceBefore.verdict) world.verdicts[id] = r.pieceBefore.verdict;
      else delete world.verdicts[id];
    }
    const message = r.choice === 'yes' ? 'is up for everyone' : r.choice === 'no' ? 'is safe on the shelf' : r.choice === 'restore' ? 'went back to how it was' : 'is waiting for another look';
    tell(by, { kind: 'answered', at: r.at, about: id, text: `Your “${thing.name}” ${message}. ${r.because}` });
  }
  if (r.target === 'wish') {
    const wish = world.wishes.find(w => w.id === r.id && w.room === null && w.offered);
    if (!wish) return;
    if (r.choice === 'small' || r.choice === 'bigger') wish.sharing = r.choice;
    if (r.choice === 'no') wish.sharing = 'held';
    if (r.choice === 'restore') wish.sharing = r.wishBefore;
    const message = openWish(wish) ? 'Others can read and back your wish now.' : 'Your wish is in your pocket.';
    tell(wish.by, { kind: 'answered', at: r.at, about: wish.id, text: `${message} ${r.because}` });
  }
  if (r.target === 'priority') {
    const wish = world.wishes.find(w => w.id === r.id);
    if (wish) tell(wish.by, { kind: 'answered', at: r.at, about: wish.id, text: `Your wish moved to the front of the night’s list. ${r.because}` });
  }
}
