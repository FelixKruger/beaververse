import type { World } from './room.ts';
/** Erasure is a replacement snapshot, never another fact that leaves the old words underneath. */
export function forgotten(world: World, owner: string, take: boolean): World {
  const w: World = JSON.parse(JSON.stringify(world));
  delete w.people[owner]; delete w.links[owner]; delete w.removed[owner];
  for (const [key, i] of Object.entries(w.isles)) if ((i.by ?? key) === owner) delete w.isles[key];
  const wished = new Set(w.wishes.filter(n => n.by === owner).map(n => n.id));
  w.wishes = w.wishes.filter(n => n.by !== owner);
  for (const wish of w.wishes) if (wish.votes) wish.votes = wish.votes.filter(v => v.by !== owner);
  // Lines about a departed person or their things go. They are found by who they are about, never by a word in them: somebody called "your" must not take everybody's news along.
  const name = world.people[owner]?.name, theirs = new Set(Object.values(world.pieces).flat().filter((p) => p.by === owner).map((p) => p.id));
  w.rulings = (w.rulings ?? []).filter(r => !theirs.has(r.id) && !wished.has(r.id) && !(r.wish && wished.has(r.wish)) && !(name && r.because.includes(name)));
  // Lines from before that was written down can only be known by how the town words them.
  const old = (n: { who?: string; text: string }): boolean => !!name && !n.who && [' set a log across', ' carried on with your', ' gave Old Plonk'].some((rest) => n.text.startsWith(name + rest));
  delete w.news[owner];
  for (const [who, notes] of Object.entries(w.news)) w.news[who] = notes.filter((n) => n.who !== owner && !old(n) && !(n.about && (theirs.has(n.about) || wished.has(n.about))));
  const standing = new Set([...Object.values(w.pieces).flat().filter(p => !(take && p.by === owner)), ...w.rim, ...w.bands.flatMap(b => b.logs)].filter(p => !(take && p.by === owner)).map(p => p.id));
  for (const i of [...Object.values(w.isles), ...Object.values(w.links), ...Object.values(w.removed)]) standing.add(i.id);
  for (const [key, ids] of Object.entries(w.reports)) { const left = ids.filter(id => id !== owner); if (left.length && standing.has(key)) w.reports[key] = left; else delete w.reports[key]; }
  for (const key of Object.keys(w.verdicts)) if (!standing.has(key)) delete w.verdicts[key];
  // The name of their AI is something they chose to show, so it goes with them.
  const logs = <T extends { by: string; maker?: string; mark: number }>(all: T[]) => all.filter(n => !(take && n.by === owner)).map(n => n.by === owner ? { ...n, by: 'forgotten', maker: undefined, mark: 0, how: undefined, ai: undefined } : n);
  w.rim = logs(w.rim); for (const b of w.bands) b.logs = logs(b.logs);
  // Only a ring that really lost a log starts waiting again. One that is still full goes up as it should.
  if (w.rim.length < world.rim.length) w.full = null;
  for (const key of Object.keys(w.pieces)) w.pieces[key] = logs(w.pieces[key]!).map(p => ({ ...p, thing: { ...p.thing, by: undefined }, rings: logs(p.rings) }));
  return w;
}
