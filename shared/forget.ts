import type { World } from './room.ts';
/** Erasure is a replacement snapshot, never another fact that leaves the old words underneath. */
export function forgotten(world: World, owner: string, take: boolean): World {
  const w: World = JSON.parse(JSON.stringify(world));
  delete w.people[owner]; delete w.links[owner]; delete w.removed[owner];
  for (const [key, i] of Object.entries(w.isles)) if ((i.by ?? key) === owner) delete w.isles[key];
  const wished = new Set(w.wishes.filter(n => n.by === owner).map(n => n.id));
  w.wishes = w.wishes.filter(n => n.by !== owner);
  for (const wish of w.wishes) if (wish.votes) wish.votes = wish.votes.filter(v => v.by !== owner);
  // News can quote a departed person's name or wish. Those lines go. Everybody else keeps theirs.
  const name = world.people[owner]?.name, said = world.wishes.filter((n) => n.by === owner).map((n) => n.text), theirs = new Set(Object.values(world.pieces).flat().filter((p) => p.by === owner).map((p) => p.id));
  w.rulings = (w.rulings ?? []).filter(r => !theirs.has(r.id) && !wished.has(r.id) && !(r.wish && wished.has(r.wish)) && !(name && r.because.includes(name)));
  delete w.news[owner];
  for (const [who, notes] of Object.entries(w.news)) w.news[who] = notes.filter((n) => n.who !== owner && !(name && n.text.includes(name)) && !said.some((t) => n.text.includes(t)) && !(n.about && (theirs.has(n.about) || wished.has(n.about))));
  for (const [key, ids] of Object.entries(w.reports)) w.reports[key] = ids.filter(id => id !== owner);
  const logs = <T extends { by: string; maker?: string; mark: number }>(all: T[]) => all.filter(n => !(take && n.by === owner)).map(n => n.by === owner ? { ...n, by: 'forgotten', maker: undefined, mark: 0 } : n);
  w.rim = logs(w.rim); for (const b of w.bands) b.logs = logs(b.logs);
  if (take) w.full = null;
  for (const key of Object.keys(w.pieces)) w.pieces[key] = logs(w.pieces[key]!).map(p => ({ ...p, thing: { ...p.thing, by: undefined }, rings: logs(p.rings) }));
  return w;
}
