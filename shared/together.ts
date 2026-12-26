// One thing the whole town builds together. The Architect picks it from what people wish for, and anybody's thing that fits counts:
// carved by words, by hand, by an agent whose person said yes, or by the night shift. When it is finished the Architect picks the next.
import type { Thing } from './thing.ts';
import type { Piece, World } from './room.ts';
import { openWish } from './town-decisions.ts';
import { SPOTS } from './plan.ts';

export interface Theme { id: string; /** Fits after "We are making". */ name: string; /** Ways in, all of which the word sketch can draw. */ ideas: readonly string[]; words: RegExp; has?: (t: Thing) => boolean }
const some = (words: string) => new RegExp(`\\b(?:${words})(?:s|es|ing)?\\b`, 'i');
const does = (what: string) => (t: Thing) => t.habits.some((h) => h.do === what);
export const THEMES: readonly Theme[] = [
  { id: 'seats', name: 'places to sit', ideas: ['a bench for two', 'a throne for a mouse', 'a chair with only one leg', 'a rocking chair', 'a chair with a cat asleep on it', 'a stool with a cushion'], words: some('seat|sit|sitt|bench|stool|chair|armchair|sofa|couch|swing|hammock|throne|cushion|bed|nest') },
  { id: 'lights', name: 'lights for the dark', ideas: ['a mushroom with a candle', 'a small ghost with a candle', 'a lamp with a hat', 'a lantern on a mushroom', 'a snail with a lamp', 'a bear hugging a lantern'], words: some('light|lamp|lantern|candle|glow|glowworm|moon|star|firefly|fireflies|torch|beacon|lighthouse'), has: does('glow') },
  { id: 'sounds', name: 'things that make a sound', ideas: ['a bell that hums at night', 'a drum that wakes a duck', 'a brass horn', 'an octopus playing the piano', 'a fox with an accordion', 'a snail that plays one low note'], words: some('bell|drum|chime|flute|piano|accordion|whistle|horn|harp|guitar|violin|gong|music|song|sound|melody'), has: does('note') },
  { id: 'wind', name: 'things that turn in the wind', ideas: ['a windmill on wheels', 'a snail with a propeller', 'a kite with a long tail', 'a flag on a tower', 'a machine that spins a brass cog', 'a boat with a propeller'], words: some('windmill|propeller|flag|kite|weathervane|pinwheel|whirligig|wind|spinner'), has: does('spin') },
  { id: 'water', name: 'things that like the rain', ideas: ['a whale that spits when someone slaps', 'a frog in a teacup', 'a snail under an umbrella', 'an elephant in a bath', 'two ducks under an umbrella', 'a very small fountain'], words: some('water|rain|fountain|umbrella|boat|pond|fish|duck|frog|whale|bath|puddle|cloud|well|spout'), has: does('spit') },
  { id: 'neighbours', name: 'new neighbours', ideas: ['a very shy monster', 'a hedgehog holding a balloon', 'a wooden bear with a fish', 'an owl with a hat', 'a very proud rooster', 'a dragon with a teapot'], words: some('cat|dog|bear|owl|fox|hedgehog|mouse|rabbit|bird|robin|rooster|dragon|monster|ghost|octopus|snail|turtle|elephant|badger|squirrel|neighbour|neighbor|friend|creature|animal|pet') },
  { id: 'houses', name: 'very small houses', ideas: ['a house on a snail', 'a tall crooked house', 'an owl lighthouse', 'a tower of snails', 'a house in a boot', 'a tent with a flag'], words: some('house|home|hut|tower|castle|cabin|cottage|lighthouse|tent|treehouse|chimney|shed|barn') },
  { id: 'growing', name: 'things that grow', ideas: ['a mushroom with a door', 'a very tall sunflower', 'a cactus in a teacup', 'a tree in a bath', 'a pumpkin with a door', 'a flower on a snail'], words: some('tree|flower|sunflower|rose|tulip|mushroom|plant|garden|leaf|leaves|moss|berry|berries|pumpkin|fern|cactus|vine|grow') },
];
/** Things to finish one, and how many of them one maker can bring. So it always takes at least two. */
export const NEED = 4, EACH = 2;
/** More lanterns than this would hide the water. */
export const LANTERNS = 12;
/** The word sketch builds from the ground up. It cannot hang from a branch. */
export const sketchSpot = (empty: readonly string[]) => SPOTS.find(s => !s.hangs && empty.includes(s.id))?.id;
/** After this long without anything new the Architect may turn to something people want more. With some of it made already he waits three times as long. */
const PATIENCE = 4 * 86_400_000;

export interface Together { theme: string; at: number; because: string; who: 'architect' | 'owner'; alreadyHere?: string[] }
export interface Finished { theme: string; at: number; pieces: string[]; makers: number }
export const themeCalled = (id: string | undefined): Theme | null => THEMES.find((t) => t.id === id) ?? null;
export const fits = (theme: Theme, thing: Thing): boolean => thing.kind === 'thing' && (theme.words.test(thing.name) || !!theme.has?.(thing));

const standing = (w: World) => Object.values(w.pieces).flatMap((versions) => versions.findLast((p) =>
  p.state === 'shown' && w.verdicts[p.id] !== 'undone' && w.verdicts[p.id] !== 'hidden') ?? []);
/** What counts towards the one the town is on now, oldest first. */
export function brought(w: World): Piece[] {
  const now = w.together, theme = themeCalled(now?.theme);
  if (!now || !theme) return [];
  const each = new Map<string, number>();
  const later = (p: Piece) => p.at > now.at || (p.at === now.at && now.alreadyHere && !now.alreadyHere.includes(p.id));
  return standing(w).filter((p) => later(p) && fits(theme, p.thing)).sort((a, b) => a.at - b.at)
    .filter((p) => { const n = (each.get(p.by) ?? 0) + 1; each.set(p.by, n); return n <= EACH; }).slice(0, NEED);
}
/** Ideas nobody has used yet, so that nobody is sent to make what already stands there. */
export function ideasLeft(theme: Theme, standing: readonly { name: string }[]): string[] {
  const there = standing.map((t) => t.name.toLowerCase()), left = theme.ideas.filter((idea) => !there.some((n) => `${idea.replace(/^an? /, '')} `.startsWith(`${n} `)));
  return left.length ? left : [...theme.ideas];
}
export const makersOf = (pieces: readonly Piece[]): number => new Set(pieces.map((p) => p.by)).size;

/** How many beavers want each theme: one for a shared wish that fits, one for each paw behind it, and nobody twice. */
export function wanted(w: World): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of THEMES) {
    const who = new Set<string>();
    for (const q of w.wishes) if (q.state === 'waiting' && openWish(q) && t.words.test(q.text)) { who.add(q.by); for (const v of q.votes ?? []) who.add(v.by); }
    if (who.size) out.set(t.id, who.size);
  }
  return out;
}

/** The Architect's choice. The same town always gives the same answer, so anybody can check it. */
export function choose(w: World): { theme: string; because: string } {
  const tired = new Set([w.together?.theme, ...w.finished.slice(-2).map((f) => f.theme)]), open = THEMES.filter((t) => !tired.has(t.id)), want = wanted(w);
  const first = [...open].sort((a, b) => (want.get(b.id) ?? 0) - (want.get(a.id) ?? 0))[0]!, n = want.get(first.id) ?? 0;
  if (n) return { theme: first.id, because: n === 1 ? 'Because a beaver wished for something like it.' : `Because ${n} beavers wanted something like it.` };
  const there = standing(w), count = (t: Theme) => there.filter((p) => fits(t, p.thing)).length;
  const from = w.finished.length % open.length, turned = [...open.slice(from), ...open.slice(0, from)];
  const least = turned.sort((a, b) => count(a) - count(b))[0]!, have = count(least);
  return { theme: least.id, because: have ? 'Because the town had few of them.' : 'Because the town had none when we started.' };
}
/** Time for the next one: finished, or it has been quiet for days while more beavers want something else. */
export function readyForNext(w: World, now: number): boolean {
  if (!w.together || !themeCalled(w.together.theme)) return true;
  const got = brought(w), quiet = now - Math.max(w.together.at, ...got.map((p) => p.at));
  if (got.length >= NEED) return true;
  const want = wanted(w), mine = want.get(w.together.theme) ?? 0;
  return quiet > PATIENCE * (got.length ? 3 : 1) && [...want].some(([id, n]) => id !== w.together!.theme && n > mine);
}
