import { writeTown } from '../shared/room.ts';
import type { World } from '../shared/room.ts';
/** Explicit public projection. Room codes, wish references and private islands never leave here. */
export function publicTown(world: World, now: number) {
  const pieces = Object.fromEntries(Object.entries(world.pieces).map(([spot, versions]) => [spot, versions.filter(p => p.room === null)]));
  const town = writeTown({ ...world, pieces }, now);
  const things = town.things.map(({ id, spot, thing, by, mark, at, rings }) => ({ id, spot, thing, by, mark, at, rings }));
  const islands = Object.entries(world.isles).filter(([, i]) => i.isle.door === 'open').map(([key, { id, isle, at, by, repo }]) => ({ by: by ?? key, id, isle, at, ...(repo ? { repo } : {}) }));
  const links = Object.entries(world.links).map(([by,{id,repo,at}]) => ({by,id,repo,at}));
  const makers = { ...town.makers };
  for (const {by} of [...islands,...links]) if(world.people[by]?.chosen) makers[by] = world.people[by].name;
  return { ...town, makers, things, islands, links };
}
/** Indented, with short numeric lists kept on one line. */
export const townText = (world: World, now: number): string =>
  `${JSON.stringify(publicTown(world, now), null, 1).replace(/\[\n\s+(-?[\d.]+(?:,\n\s+-?[\d.]+)*)\n\s+\]/g, (_, list: string) => `[${list.replace(/\s+/g, ' ')}]`)}\n`;
