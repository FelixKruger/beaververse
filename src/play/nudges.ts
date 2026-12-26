// The grey words: one small suggestion, after you have stood still for a while, that you can take with a tap or walk away from.
// Every line here was written by hand and points at something that is really in Nearly. If a thing moves or goes, its lines go too.
// Rules: lower case, nine words at most, true whoever reads it, never about people who are not there.
import type { ComposeKind } from '../ui/contract.ts';
import { BOOM, CREEK_LEVEL, DAM, damPoint, dockPoint, GATE, groundHeight, PLACES, SPOTS, stairPoint, TREE } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import { facing, POND, slotAt, SLOTS, stumpAt } from '../../shared/pond.ts';
import type { Thing } from '../../shared/thing.ts';
import { hashString, rng } from '../engine/noise.ts';
import { LEANINGS } from './taste.ts';
import type { Leaning, Taste } from './taste.ts';

export interface Scene {
  place: string | null;
  near: { kind: string; id: string; mine: boolean; empty?: boolean }[];
  /** What just happened, oldest first. */
  last: string[];
  alone: boolean;
  friends: number;
  /** A real agent is connected. */
  agent: boolean;
  hasLog: boolean;
  myLogs: number;
  /** There is a hole in the rim this player may fill. */
  gapOpen: boolean;
  hour: number;
  visits: number;
  /** Seconds since they last moved. */
  still: number;
  /** Ids already shown this visit. */
  asked: string[];
}
export type NudgeAct =
  | { do: 'go'; at: [number, number, number] }
  | { do: 'compose'; kind: ComposeKind; words: string; spot?: string }
  | { do: 'slap' } | { do: 'chew' } | { do: 'invite' } | { do: 'agent' } | { do: 'isle' } | { do: 'sit' };
export interface Nudge { id: string; text: string; act: NudgeAct }

// ---- Where the light can take you ----

const ground = (x: number, z: number): P3 => [x, Math.max(CREEK_LEVEL, groundHeight(x, z)), z];
const rimAt = (slot: number): P3 => { const s = slotAt(slot); return [s.x, POND.rim, s.z]; };
export const WHERE = {
  'near stump': [stumpAt('A')[0], 1, stumpAt('A')[1]], 'far stump': [stumpAt('B')[0], 1, stumpAt('B')[1]], 'pond middle': [0, POND.water, 0], rim: rimAt(9),
  tree: ground(1.8, -15.1), bite: [5.4, TREE.biteLow, -20.6], boom: BOOM.to, 'high board': BOOM.to,
  workshop: ground(-14.4, 0), grindstone: ground(-18.4, 6.4), fire: ground(-10.4, 5.4), steward: ground(-12.9, 9), perch: ground(-6.2, 10.6), 'wish-tree': ground(11.2, -5.6),
  nook: damPoint(PLACES.nook.angle, 39.4, PLACES.nook.y), falls: damPoint(0.33, 36), wall: damPoint(-0.16, 38), dock: dockPoint(), crest: damPoint(0.12, 42.8, DAM.crest), gate: [GATE.x, DAM.crest, GATE.z - 1.6], stair: stairPoint(1), 'stair foot': ground(stairPoint(0.03)[0], stairPoint(0.03)[2]),
  overflow: ground(7.6, 1.4), footbridge: ground(PLACES.footbridge.x - 2.6, PLACES.footbridge.z), willow: ground(15.6, 22.8), lunch: ground(1.2, 19.3), oak: ground(-9.4, 33.8), 'west elder': ground(-24, 15.6), 'east elder': ground(25.5, 14), creek: ground(6.6, 20.6), meadow: ground(-4, 30), valley: ground(-2, 52),
} satisfies Record<string, P3>;
export type Where = keyof typeof WHERE;

const go = (to: Where): NudgeAct & { to: Where } => ({ do: 'go', at: [...WHERE[to]] as P3, to });
const make = (words: string, spot?: string): NudgeAct => ({ do: 'compose', kind: 'thing', words, ...(spot ? { spot } : {}) });
const hat = (words: string): NudgeAct => ({ do: 'compose', kind: 'hat', words });
const wish = (words: string): NudgeAct => ({ do: 'compose', kind: 'wish', words });
const tell = (words: string): NudgeAct => ({ do: 'compose', kind: 'tell', words });
const slap: NudgeAct = { do: 'slap' }, chew: NudgeAct = { do: 'chew' }, sit: NudgeAct = { do: 'sit' }, invite: NudgeAct = { do: 'invite' }, agent: NudgeAct = { do: 'agent' }, isle: NudgeAct = { do: 'isle' };

// ---- What it can say ----

type Kind = Leaning | 'friend' | 'agent';
interface When {
  /** Only when one of these is close: a kind or id from Scene.near, or a place. */
  here?: string | string[];
  /** Only straight after one of these. */
  after?: string | string[];
  only?: (s: Scene) => boolean;
  /** Counts as its own kind for resting, apart from its leaning. */
  kind?: Kind;
}
type Row = [text: string, act: NudgeAct | ((s: Scene) => NudgeAct | null), when?: When];

const POND_THINGS = ['gap', 'rim-log', 'log', 'plonk', 'pond', 'stump'];
const freePaws = (s: Scene) => !s.hasLog, holed = (s: Scene) => s.gapOpen && !s.hasLog, together = (s: Scene) => s.friends > 0, been = (s: Scene) => s.visits > 1;
const night = (s: Scene) => s.hour >= 0.55 && s.hour < 0.9, evening = (s: Scene) => s.hour >= 0.42 && s.hour < 0.9;
/** The log straight across the water from the one beside you. */
const across: Row[1] = (s) => { const id = s.near.find((n) => n.kind === 'rim-log')?.id.match(/\d+/)?.[0]; return id && +id < SLOTS ? { do: 'go', at: rimAt(facing(+id)) } : null; };

const ROWS: Record<Leaning, Row[]> = {
  carving: [
    ['bouncy mushrooms lead to the high board', go('high board')],
    ['chew this log into a note', chew, { here: 'log', only: freePaws }],
    ['chew the middle thin for a low note', chew, { only: freePaws }],
    ['chew the ends thin for a high note', chew, { only: freePaws }],
    ['chew two thin spots into one log', chew, { only: freePaws }],
    ['chew one shaped like a bottle', chew, { only: freePaws }],
    ['you may leave a log plain, too', chew, { only: freePaws }],
    ['now chew the ugliest log you can', chew, { only: (s) => s.myLogs > 0 && freePaws(s) }],
    ['chew a log to plug a pond leak', chew, { only: holed }],
    ['old plonk has rough drafts in the workshop', go('workshop')],
    ['an unfinished wooden beaver sits in the workshop', go('workshop')],
    ['nobody is using the grindstone', go('grindstone')],
    ['somebody started a log and went to lunch', go('lunch')],
    ['see the old tooth marks in the giant tree', go('bite')],
    ['beavers never sweep. look under the tree', go('tree')],
    ['one board on the tree door does not match', go('tree')],
    ['there is a bandage on that tree. really', go('bite')],
    ['give old plonk a teapot for a hat', hat('a teapot')],
    ['he has the head for a very tall hat', hat('a very tall hat'), { here: 'plonk' }],
    ['make plonk a hat a frog can sit on', hat('a hat with a frog on top')],
    ['make old plonk a feathered hat', hat('a hat made of feathers')],
    ['wish for a log three beavers long', wish('a log three beavers long, to chew together')],
    ['check the pond logs to see who chewed them', go('rim')],
    ['make something with one leg too many', make('a stool with five legs')],
    ['a very small beaver, carved by a smaller one', make('a very small wooden beaver')],
  ],
  sound: [
    ['chew a log as low as it goes', chew, { only: freePaws }],
    ['chew the lowest note you can', chew, { only: freePaws }],
    ['plug a pond leak to add a note', chew, { only: holed }],
    ['slap, count to eight, watch the far stump', slap, { here: POND_THINGS }],
    ['slap the far stump to play the pond backwards', go('far stump')],
    ['try slapping from the far stump next', go('far stump'), { after: 'slap' }],
    ['hear the log across the pond next', across, { here: 'rim-log' }],
    ['logs across the pond play together', go('rim')],
    ['get thrown into the bell. any head will do', go('far stump')],
    ['that was the bell. again?', slap, { after: 'bell' }],
    ['slap softly. gentle waves play the logs too', slap, { here: POND_THINGS }],
    ['sit by the pond and listen', sit, { here: POND_THINGS }],
    ['stand between the waterfalls and listen', go('falls')],
    ['listen to the dam wall dripping', go('wall')],
    ['the dam is hollow in places. slap it', go('crest')],
    ['slap the wood. it answers differently', slap, { here: ['dock', 'gate', 'crest', 'crest-rail'] }],
    ['swim out and slap right in the middle', go('pond middle')],
    ['wish for a frog who knows one song', wish('a frog who knows one song and is proud of it')],
    ['wish for a door that plays three notes', wish('a door that plays three notes')],
    ['make a tiny bell that rings on touch', make('a very small bell that rings when you touch it')],
    ['make plonk a hat with bells on', hat('a hat with three bells on it')],
    ['build a drum that plays on a slap', make('a drum that plays when a tail comes down')],
    ['build a pot that hums at night', make('a clay pot that hums at night')],
    ['build a chime that rings when people pass', make('a chime that rings when somebody comes near')],
  ],
  water: [
    ['a dry bench hides behind one waterfall', go('nook')],
    ['there is a dry seat behind the west waterfall', go('nook')],
    ['walk off the high plank into the pond', go('boom')],
    ['belly-flop off the high plank. it is traditional', go('boom')],
    ['the lake is up there. yes, above the roofs', go('crest')],
    ['follow the creek until it goes quiet', go('valley')],
    ['the creek goes under the bridge. so could you', go('footbridge')],
    ['stand in the waterfall spray', go('falls')],
    ['lily pads ride every wave. watch one', slap, { here: POND_THINGS }],
    ['there are bulrushes behind the far stump', go('far stump')],
    ['walk the whole pond edge without getting wet', go('rim')],
    ['the willow has let its hair down. go under', go('willow')],
    ['ride the log flume down again', go('gate')],
    ['ride the flume with your eyes open', go('gate')],
    ['visit the boat dock up on the dam', go('dock')],
    ['the fire is kind to wet beavers', go('fire'), { after: ['swim', 'rally', 'bell'] }],
    ['the pond is leaking. chew a plug', chew, { only: holed }],
    ['wish for a fish who is afraid of water', wish('a fish who is afraid of water')],
    ['make a teapot that spits on waves', make('a teapot that spits when a ring crosses the pond')],
    ['make a frog that spits when you pass', make('a frog that spits when you come near')],
    ['make plonk a hat with a rain cloud', hat('a hat with a blue cloud on top')],
    ['start an island where rain falls up', isle],
    ['see where the pond feeds the creek', go('overflow')],
  ],
  how: [
    ['why do waves bounce back? slap and see', slap, { here: POND_THINGS }],
    ['the pond is oval, so waves bounce back', go('rim')],
    ['ask bramble whose idea the tree was', go('steward')],
    ['bramble has measured you. ask her about the town', go('steward')],
    ['so what is holding that tree up?', go('bite')],
    ['a wheel in the workshop is missing two teeth', go('workshop')],
    ['the workshop beam sagged. see how they fixed it', go('workshop')],
    ['the chimney leans on the hall, which leans back', go('workshop')],
    ['climb the stairs to see the lake above', go('stair')],
    ['follow the flume back to where it starts', go('gate')],
    ['fourteen pond logs go up to hold the tree', go('tree')],
    ['check a pond log to learn its note', go('rim')],
    ['see how they wedged the tree props', go('bite')],
    ['there are thirteen summers in that stump', go('near stump')],
    ['walk out on the springy diving plank', go('boom')],
    ['three waterfalls, one creek. find the join', go('falls')],
    ['wish for a clock that only knows dusk', wish('a clock that only knows dusk')],
    ['wish for a bridge that does something odd', wish('a bridge that ')],
    ['build a tiny machine with a brass cog', make('a very small machine that spins a brass cog')],
    ['build a machine for saying good morning', make('a small machine that hops when you come near')],
    ['build a wooden box that opens on touch', make('a wooden box that opens when you touch it')],
    ['make plonk a hat with a spinning cog', hat('a hat with a brass cog that spins')],
    ['ask your agent how this works', tell('how does this work?'), { here: ['thing', 'rim-log', 'plonk', 'gate'], only: (s) => s.agent, kind: 'agent' }],
    ['how did they fix the tree? count the props', go('bite')],
  ],
  far: [
    ['look down from the high diving plank', go('boom')],
    ['there is a plank sticking out of that tree', go('boom')],
    ['see the pond from where the bell hangs', go('boom')],
    ['climb the stair. do not look back until halfway', go('stair')],
    ['walk along the top of the dam', go('crest')],
    ['look at the roofs from above. they are mossy', go('crest')],
    ['one window is lit, far down the valley', go('valley')],
    ['walk away until the town fits behind your paw', go('meadow')],
    ['climb into the tree’s bite. mind the teeth', go('bite')],
    ['see the glowing ember in the tree notch', go('bite'), { only: evening }],
    ['two old trees watch the edges. visit one', go('west elder')],
    ['the east tree is the shorter one. be kind', go('east elder')],
    ['there is a golden oak past the meadow', go('oak')],
    ['drowned trees stand in the lake. go and see', go('dock')],
    ['see the island lights out on the lake', go('dock')],
    ['climb the dam stairs for the view', go('stair')],
    ['there are birds over the lake. count them', go('crest'), { only: (s) => !night(s) }],
    ['start an island. nobody has to see it', isle],
    ['start an island with low gravity', isle],
    ['describe an island in one sentence', isle, { here: 'dock' }],
    ['type one idea to make an island', isle, { here: 'dock' }],
    ['wish for a ladder one rung too short', wish('a ladder that is one rung too short')],
    ['build a tall lantern that glows at night', make('a tall lantern that glows at night')],
    ['build a red kite that sways here', make('a red kite that sways')],
  ],
  company: [
    ['the fire has room for one more', go('fire')],
    ['sit. somebody may join you, or not', sit, { here: ['fire', 'seat', 'nook'] }],
    ['you could stay here a while', sit, { here: 'nook' }],
    ['there is a bench for two behind the waterfall', go('nook')],
    ['plonk is good company. he never interrupts', go('far stump')],
    ['make plonk a fish-shaped hat', hat('a hat shaped like a fish'), { here: 'plonk' }],
    ['make plonk a glowing lantern hat', hat('a hat with a lantern on top that glows at night'), { here: 'plonk' }],
    ['bramble will talk to you. briefly', go('steward')],
    ['see what became of your wishes', go('wish-tree')],
    ['chew a log to match one across the pond', chew, { only: holed }],
    ['slap once. that is hello here', slap, { here: 'person' }],
    ['stand on the stump across from them', go('far stump'), { only: together }],
    ['one slaps, one flies. decide', go('far stump'), { only: together }],
    ['race them to the top of the stair', go('stair'), { only: together }],
    ['slap as the wave returns to build it up', slap, { after: 'rally' }],
    ['visit your own log in the pond edge', go('rim'), { only: (s) => been(s) && s.myLogs > 0 }],
    ['wish for a door that needs two beavers', wish('a door that only opens for two beavers')],
    ['build a chair that glows when people pass', make('a small chair that glows when somebody comes near')],
    ['build a lantern for whoever arrives next', make('a small lantern that glows when you come near')],
    ['build a wooden owl that hops on approach', make('a wooden owl that hops when somebody comes near')],
    ['this pond is better with two. invite someone', invite, { only: (s) => s.friends === 0, kind: 'friend' }],
    ['plonk cannot slap back. invite a friend', invite, { only: (s) => s.friends === 0, kind: 'friend' }],
    ['invite a friend to plug your opposite gap', invite, { only: (s) => s.friends === 0 && s.myLogs > 0, kind: 'friend' }],
    ['nobody to race up the dam. invite a friend', invite, { only: (s) => s.alone, here: ['dock', 'gate', 'stair'], kind: 'friend' }],
    ['invite your own agent to be this light', agent, { only: (s) => !s.agent, kind: 'agent' }],
    ['bring your own agent to replace this light', agent, { only: (s) => !s.agent, here: ['perch', 'fire', 'seat'], kind: 'agent' }],
    ['ask your agent what it would change here', tell('what would you change here?'), { only: (s) => s.agent, kind: 'agent' }],
    ['ask your agent to suggest a pond log', tell('pick a gap and offer me a log for it'), { only: (s) => s.agent && s.gapOpen, kind: 'agent' }],
  ],
};

/** Three each for the open spots, shown only beside an empty one. */
const AT_SPOTS: Record<string, [lean: Leaning, text: string, words: string][]> = {
  'fire-side': [['company', 'a bench that only fits two', 'a bench for two that glows at night'], ['how', 'a kettle that tells on whoever comes near', 'a kettle that puffs when somebody comes near'], ['sound', 'a stool that hums when you touch it', 'a stool that hums when you touch it']],
  signpost: [['company', 'something pleased to see every single person', 'a wooden dog that hops when somebody comes near'], ['water', 'a frog that spits as they land', 'a frog that spits when a ring crosses the pond'], ['far', 'a lantern you could steer by while falling', 'a tall lantern that glows at night']],
  'creek-stone': [['how', 'a wheel. the creek will do the work', 'a water wheel that spins all the time'], ['water', 'the creek would like something to push', 'a wooden wheel that spits as it spins'], ['sound', 'a wheel with one loud tooth', 'a wooden wheel that spins and plays a low note']],
  'footbridge-end': [['company', 'a guard who is no good at it', 'a small stone guard that sways when somebody comes near'], ['sound', 'a toll bell. the toll is one slap', 'a bell that rings when a tail comes down'], ['carving', 'an otter on guard, asleep', 'a sleeping wooden otter that puffs at night']],
  'root-hollow': [['company', 'somebody small could live here. who?', 'a small snail with a lantern on its back'], ['far', 'a door with nothing behind it yet', 'a small round door that opens when you touch it'], ['sound', 'something in here that snores after dark', 'a sleeping mouse that hums at night']],
  'big-root': [['carving', 'a mushroom with a front door', 'a big mushroom with a small door'], ['how', 'mushrooms that light up one by one', 'three mushrooms that glow at night'], ['sound', 'a mushroom you can play with your tail', 'a mushroom that plays a note when a tail comes down']],
  'workshop-yard': [['how', 'a machine that does one thing, proudly', 'a small machine that spins a brass cog'], ['carving', 'a chair nobody has given legs yet', 'a chair with only one leg'], ['company', 'start it. leave the good part for someone', 'half a boat']],
  'wish-branch': [['sound', 'a chime made of leftover spoons', 'a chime that rings when somebody comes near'], ['far', 'a kite that never got down', 'a red kite that sways'], ['water', 'a teapot that rains a little', 'a teapot that spits when a ring crosses the pond']],
  'west-lawn': [['far', 'a snail big enough to stand on', 'a giant snail with a ladder'], ['carving', 'a hill, but made of chairs', 'a tall tower of chairs'], ['how', 'a tower that wobbles on purpose', 'a tall tower that sways when somebody comes near']],
  'east-lawn': [['company', 'two drums, too far apart for one beaver', 'two drums that play when you touch them'], ['sound', 'two bells that disagree', 'two bells that ring when you touch them'], ['how', 'a seesaw with opinions', 'a seesaw that sways when you touch it']],
  meadow: [['sound', 'a horn the whole valley can hear', 'a giant horn that plays a low note at night'], ['far', 'a drum for calling people home', 'a big drum that plays when you touch it'], ['how', 'a windmill that hums as it goes', 'a windmill that hums and spins all the time']],
  'willow-bank': [['water', 'a seat with its feet in the creek', 'a bench with its feet in the water'], ['company', 'room for two, and nothing to say', 'a swing for two that sways'], ['sound', 'somewhere that only hums after dark', 'a stone seat that hums at night']],
  'crest-rail': [['far', 'a kite, tied where the whole town sees it', 'a kite with a long tail that sways'], ['how', 'a weathervane that is always slightly wrong', 'a brass duck weathervane that spins'], ['sound', 'bottles that whistle when the wind comes', 'five bottles that whistle all the time']],
  'bite-shelf': [['company', 'a smaller light, to keep the ember company', 'a small lantern that glows at night'], ['sound', 'a cricket to keep the ember awake', 'a cricket that plays a note at night'], ['carving', 'a carved beaver warming its paws', 'a small wooden beaver that sways']],
};

interface Line { id: string; text: string; lean: Leaning; kind: Kind; act: Row[1]; when: When }
const slug = (text: string) => text.replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** Every line there is, in one list. */
export const LINES: readonly Line[] = [
  ...LEANINGS.flatMap(({ id: lean }) => ROWS[lean].map(([text, act, when = {}]): Line => ({ id: slug(text), text, lean, kind: when.kind ?? lean, act, when }))),
  ...SPOTS.flatMap((spot) => (AT_SPOTS[spot.id] ?? []).map(([lean, text, words]): Line => ({ id: slug(text), text, lean, kind: lean, act: make(words, spot.id), when: { here: spot.id, only: (s) => s.near.some((n) => n.empty && (n.id === spot.id || n.id === `spot-${spot.id}`)) } }))),
];
const BY_ID = new Map(LINES.map((l) => [l.id, l]));

/** Every name the surroundings go by: kinds, ids, and ids without their prefix. */
function around(s: Scene): Set<string> {
  const names = new Set<string>(s.place ? [s.place] : []);
  for (const n of s.near) { names.add(n.kind); names.add(n.id); names.add(n.id.replace(/^(spot|thing)-/, '')); }
  // Beside Plonk is beside the far stump.
  if (names.has('plonk')) names.add('far stump');
  return names;
}
const some = (want: string | string[] | undefined, have: (w: string) => boolean) => want === undefined || (Array.isArray(want) ? want.some(have) : have(want));

const FIRST = 0.6, SECOND = 0.25;
/** Stillness needed before saying anything. Each one ignored makes it wait longer. */
const PATIENCE = 4, LONGER = 1.5, LONGEST = 14;

export class Nudges {
  private readonly shown = new Set<string>();
  private readonly visited = new Set<string>();
  private readonly tired = new Map<Kind, number>();
  private readonly rests = new Set<Kind>();
  private passed = 0;
  private seed: number | null = null;
  private now: Nudge | null = null;

  /** Something to suggest, or null. The same `seed` twice in a row gives the same answer, so asking every frame is harmless. */
  next(scene: Scene, taste: Taste, seed: number): Nudge | null {
    if (scene.still < Math.min(LONGEST, PATIENCE + this.passed * LONGER)) return null;
    if (seed === this.seed && this.now) return this.now;
    // Somebody new gets sent to see things before they are asked to type anything.
    const stranger = scene.visits <= 1 && !taste.leans().length;
    const names = around(scene), asked = new Set(scene.asked), just = scene.last.slice(-2), rand = rng(Math.imul(Math.floor(seed) + 1, 2654435761));
    const open = LINES.flatMap((l) => {
      if (this.shown.has(l.id) || asked.has(l.id) || this.rests.has(l.kind) || !taste.welcome(l.lean)) return [];
      if (!some(l.when.here, (w) => names.has(w)) || !some(l.when.after, (w) => just.includes(w)) || (l.when.only && !l.when.only(scene))) return [];
      const act = typeof l.act === 'function' ? l.act(scene) : l.act;
      if (!act || ('to' in act && names.has((act as { to: string }).to))) return [];
      // Talk about what is in front of them before what is across town.
      const to = 'to' in act ? (act as { to: string }).to : null, out = act.do === 'go' || act.do === 'slap' || act.do === 'chew';
      return [{ l, act, weight: (l.when.here ? 24 : l.when.after ? 12 : 1) * (to && this.visited.has(to) ? 0.05 : 1) * (stranger && !out && !l.when.here ? 0.25 : 1) }];
    });
    if (!open.length) return null;

    const leans = taste.leans(), roll = rand(), have = (id: Leaning | undefined) => id !== undefined && open.some((o) => o.l.lean === id);
    let lean = roll < FIRST ? leans[0] : roll < FIRST + SECOND ? leans[1] : undefined;
    if (!have(lean)) {
      const others = LEANINGS.map((l) => l.id).filter((id) => have(id) && (roll >= FIRST + SECOND || !leans.length ? !leans.slice(0, 2).includes(id) : true));
      const wanted = roll < FIRST + SECOND ? leans.slice(0, 2).find(have) : undefined;
      lean = wanted ?? others[Math.floor(rand() * others.length)] ?? open[0]!.l.lean;
    }
    const pool = open.filter((o) => o.l.lean === lean), total = pool.reduce((a, o) => a + o.weight, 0);
    let at = rand() * total, pick = pool[pool.length - 1]!;
    for (const o of pool) { at -= o.weight; if (at <= 0) { pick = o; break; } }
    const { to, ...act } = pick.act as NudgeAct & { to?: string };
    if (to) this.visited.add(to);
    this.shown.add(pick.l.id);
    this.seed = seed;
    return (this.now = { id: pick.l.id, text: pick.l.text, act });
  }

  /** It faded, or they walked off. Two of a kind and that kind stays quiet for the visit. One is enough for asking about friends or agents. */
  ignored(id: string): void {
    const kind = BY_ID.get(id)?.kind;
    this.now = null;
    if (!kind) return;
    this.passed++;
    const n = (this.tired.get(kind) ?? 0) + 1;
    this.tired.set(kind, n);
    if (n >= 2 || kind === 'friend' || kind === 'agent') this.rests.add(kind);
  }
  took(id: string): void {
    const kind = BY_ID.get(id)?.kind;
    this.now = null;
    this.passed = Math.max(0, this.passed - 2);
    if (kind) this.tired.delete(kind);
  }

  /** The rest of a half-typed idea, the way an editor finishes a line. Null when it has nothing honest to add. */
  finish(kind: ComposeKind, typed: string, scene: Scene, taste: Taste): string | null { return finish(kind, typed, scene, taste); }
}

// ---- Finishing what somebody has started to type ----

type End = [lean: Leaning | null, words: string];
type Join = 'that' | 'with' | 'made of' | 'for';
interface Noun { words: string[]; that: End[]; dream: End[]; with?: End[] }

/** What parts can do, so a sketch can really do it: play, glow, hop, spin, sway, spit, puff, open. */
const NOUNS: Record<string, Noun> = {
  seat: {
    words: ['chair', 'bench', 'stool', 'swing', 'seat', 'hammock', 'sofa', 'throne', 'bed', 'rocking chair'],
    that: [['sound', 'hums when you touch it'], ['company', 'glows when somebody comes near'], ['how', 'spins when you touch it'], ['water', 'spits when a ring crosses the pond'], ['far', 'sways as if it were somewhere high'], ['carving', 'sways because one leg is short']],
    dream: [['company', 'remembers who sat in it'], ['sound', 'creaks in tune'], ['how', 'folds itself up when nobody is looking'], ['water', 'floats off if you fall asleep'], ['far', 'faces wherever you have not been'], ['carving', 'grows a new leg every spring']],
    with: [['carving', 'one short leg'], ['how', 'a lever nobody has explained'], ['company', 'room for one more'], ['water', 'its feet in the water'], ['sound', 'a bell under the cushion'], ['far', 'a very tall back']],
  },
  lamp: {
    words: ['lantern', 'lamp', 'light', 'candle', 'torch'],
    that: [['company', 'glows when somebody comes near'], ['far', 'glows at night'], ['water', 'glows when a ring crosses the pond'], ['how', 'opens and glows when you touch it'], ['sound', 'glows and hums at night'], ['carving', 'glows and sways a little']],
    dream: [['company', 'stays lit until everyone is home'], ['far', 'leads you somewhere new'], ['how', 'only knows dusk'], ['sound', 'goes out if you whistle'], ['water', 'works best underwater'], ['carving', 'shines through its own tooth marks']],
    with: [['carving', 'tooth marks for windows'], ['far', 'a very long pole'], ['company', 'two flames'], ['sound', 'a small bell underneath'], ['how', 'a brass cog on top'], ['water', 'a fish inside']],
  },
  music: {
    words: ['bell', 'chime', 'drum', 'flute', 'horn', 'whistle', 'gong', 'harp', 'trumpet', 'bottle'],
    that: [['sound', 'plays a low note when you touch it'], ['water', 'plays when a ring crosses the pond'], ['company', 'plays when somebody comes near'], ['far', 'plays at night'], ['how', 'spins and plays when a tail comes down'], ['carving', 'plays and sways']],
    dream: [['sound', 'only knows the ending'], ['company', 'needs two beavers to play'], ['far', 'you can hear from the lake'], ['how', 'shows you which part is humming'], ['water', 'sounds different when it is wet'], ['carving', 'changes its note when you chew it']],
    with: [['sound', 'one wrong note'], ['carving', 'tooth marks all the way round'], ['how', 'a brass cog'], ['company', 'two ends to blow in'], ['far', 'a very long rope'], ['water', 'a puddle inside']],
  },
  hat: {
    words: ['hat', 'cap', 'crown', 'helmet', 'bonnet'],
    that: [['how', 'spins when he lands'], ['sound', 'plays a note when a ring crosses the pond'], ['water', 'spits when a ring crosses the pond'], ['far', 'glows at night'], ['company', 'opens when somebody comes near'], ['carving', 'sways']],
    dream: [['company', 'fits two'], ['far', 'comes down later than he does'], ['how', 'counts how often he has been thrown'], ['water', 'rains on the person next to you'], ['sound', 'hums when he is nervous'], ['carving', 'was a log this morning']],
    with: [['company', 'a frog on top'], ['far', 'a very long feather'], ['how', 'a brass cog that spins'], ['water', 'a blue cloud on top'], ['sound', 'three bells'], ['carving', 'a bite out of the brim']],
  },
  house: {
    words: ['house', 'hut', 'birdhouse', 'lodge', 'cabin', 'nest', 'tent', 'shed'],
    that: [['company', 'glows when somebody comes near'], ['sound', 'hums at night'], ['how', 'opens when you touch it'], ['far', 'glows at night'], ['carving', 'sways in the wind'], ['water', 'puffs when a ring crosses the pond']],
    dream: [['company', 'always has one more room'], ['carving', 'was a log once and misses it'], ['far', 'is slightly further away than it looks'], ['how', 'tidies itself, badly'], ['sound', 'snores'], ['water', 'moves upstream every spring']],
    with: [['carving', 'a round door'], ['far', 'a window at the very top'], ['company', 'two front doors'], ['how', 'a chimney that puffs'], ['water', 'moss on the roof'], ['sound', 'a bell for a doorknob']],
  },
  door: {
    words: ['door', 'gate', 'window'],
    that: [['how', 'opens when you touch it'], ['company', 'opens when somebody comes near'], ['sound', 'plays a note and opens'], ['far', 'opens at night'], ['water', 'opens when a ring crosses the pond'], ['carving', 'opens, slowly']],
    dream: [['company', 'only opens for two'], ['sound', 'opens on the last note'], ['far', 'leads somewhere different on tuesdays'], ['how', 'is locked from both sides'], ['water', 'opens on the bottom of the lake'], ['carving', 'you have to chew your way through']],
    with: [['carving', 'one board that does not match'], ['far', 'nothing behind it'], ['company', 'two handles'], ['how', 'too many hinges'], ['sound', 'a squeak in d major'], ['water', 'a cat flap for fish']],
  },
  creature: {
    words: ['frog', 'snail', 'owl', 'heron', 'cat', 'dog', 'dragon', 'fish', 'duck', 'beaver', 'otter', 'mouse', 'bird', 'bear', 'cricket', 'moth', 'turtle', 'hedgehog', 'fox', 'rabbit', 'whale', 'beetle', 'goose', 'giant', 'troll', 'guard', 'wolf', 'horse', 'pig', 'sheep', 'spider', 'bee', 'butterfly', 'crab', 'octopus', 'penguin', 'squirrel', 'lion', 'deer', 'goat', 'ghost', 'gnome', 'monster', 'crow', 'newt', 'toad'],
    that: [['company', 'hops when somebody comes near'], ['sound', 'plays a low note at night'], ['water', 'spits when a ring crosses the pond'], ['how', 'spins when you touch it'], ['far', 'glows at night'], ['carving', 'sways when you touch it']],
    dream: [['company', 'pretends not to like you'], ['sound', 'knows one song and is proud of it'], ['water', 'is afraid of water'], ['how', 'takes things apart when you are not looking'], ['far', 'has seen the other side of the lake'], ['carving', 'is still half a log']],
    with: [['far', 'a lantern on its back'], ['company', 'a smaller one on top'], ['carving', 'a very round belly'], ['sound', 'a bell round its neck'], ['how', 'a brass key in its side'], ['water', 'wet feet']],
  },
  machine: {
    words: ['wheel', 'water wheel', 'mill', 'windmill', 'cog', 'clock', 'machine', 'crane', 'weathervane', 'pump', 'robot'],
    that: [['how', 'spins all the time'], ['water', 'spins and spits'], ['sound', 'spins and plays a low note'], ['company', 'spins when somebody comes near'], ['far', 'spins and glows at night'], ['carving', 'spins and sways']],
    dream: [['how', 'does one thing, proudly'], ['far', 'points at the nearest edge'], ['company', 'needs somebody at each end'], ['sound', 'ticks only when you listen'], ['water', 'pushes the creek uphill'], ['carving', 'chews its own spare parts']],
    with: [['how', 'one cog left over'], ['sound', 'one loud tooth'], ['company', 'two handles'], ['carving', 'wooden teeth'], ['water', 'a puddle under it'], ['far', 'a flag on top']],
  },
  bridge: {
    words: ['bridge', 'path', 'stair', 'step', 'ladder', 'slide'],
    that: [['company', 'glows when somebody comes near'], ['sound', 'plays a note when you touch it'], ['water', 'puffs when a ring crosses the pond'], ['far', 'glows at night'], ['how', 'opens when a tail comes down'], ['carving', 'sways']],
    dream: [['company', 'remembers who crossed it'], ['how', 'knows how heavy you are and is kind about it'], ['sound', 'plays your footsteps back'], ['far', 'is longer on the way out'], ['water', 'lifts its skirts when the creek is high'], ['carving', 'is one plank short on purpose']],
    with: [['company', 'a bench in the middle'], ['carving', 'one plank that does not match'], ['sound', 'a bell at each end'], ['far', 'a kite tied to it'], ['how', 'a crank'], ['water', 'a frog under it']],
  },
  boat: {
    words: ['boat', 'raft', 'ship', 'canoe', 'leaf boat'],
    that: [['water', 'sways when a ring crosses the pond'], ['far', 'glows at night'], ['company', 'glows when somebody comes near'], ['sound', 'plays a low note when you touch it'], ['how', 'spins when you touch it'], ['carving', 'sways']],
    dream: [['far', 'has been further than it says'], ['company', 'will not leave without two'], ['water', 'prefers the bottom'], ['sound', 'hums the way home'], ['how', 'rows itself, in circles'], ['carving', 'you can eat in an emergency']],
    with: [['far', 'a red sail'], ['company', 'two seats'], ['water', 'a small hole'], ['how', 'a wheel on each side'], ['sound', 'a bell'], ['carving', 'a carved duck in front']],
  },
  plant: {
    words: ['flower', 'mushroom', 'tree', 'bush', 'vine', 'sunflower', 'cactus', 'toadstool', 'garden'],
    that: [['far', 'glows at night'], ['sound', 'plays a note when a tail comes down'], ['how', 'opens when you touch it'], ['company', 'opens when somebody comes near'], ['water', 'puffs when a ring crosses the pond'], ['carving', 'sways']],
    dream: [['company', 'only flowers when there are two of you'], ['carving', 'grows back wherever you bite it'], ['how', 'turns to look at whoever is talking'], ['far', 'is taller every time you come back'], ['sound', 'rustles a tune'], ['water', 'drinks the fog']],
    with: [['carving', 'a small door'], ['company', 'a swing on it'], ['far', 'a ladder up the middle'], ['how', 'cogs for petals'], ['sound', 'bells for fruit'], ['water', 'rain on its own leaves']],
  },
  pot: {
    words: ['teapot', 'kettle', 'cup', 'pot', 'mug', 'bowl', 'bucket', 'barrel', 'jar'],
    that: [['water', 'spits when a ring crosses the pond'], ['how', 'puffs when you touch it'], ['company', 'puffs when somebody comes near'], ['sound', 'hums at night'], ['far', 'glows at night'], ['carving', 'sways']],
    dream: [['company', 'is always just enough for two'], ['water', 'is never quite full'], ['sound', 'whistles the last thing it heard'], ['how', 'pours upwards'], ['far', 'tastes of wherever you are'], ['carving', 'has been mended more than it has been used']],
    with: [['water', 'a hole in it'], ['company', 'two spouts'], ['carving', 'a bite out of the rim'], ['sound', 'a whistle for a lid'], ['how', 'legs'], ['far', 'a tiny lighthouse inside']],
  },
};
const ANYTHING: Noun = {
  words: [],
  that: [['company', 'hops when somebody comes near'], ['sound', 'hums at night'], ['how', 'opens when you touch it'], ['water', 'spits when a ring crosses the pond'], ['far', 'glows at night'], ['carving', 'sways']],
  dream: [['company', 'remembers who was here last'], ['how', 'explains itself if you ask nicely'], ['sound', 'only hums when nobody is listening'], ['water', 'goes home when it rains'], ['far', 'is never quite where you left it'], ['carving', 'has a few bites left in it']],
  with: [['carving', 'moss on its north side'], ['how', 'a cog that turns'], ['sound', 'a bell underneath'], ['company', 'a smaller one beside it'], ['far', 'a lantern on top'], ['water', 'a puddle of its own']],
};
const MADE_OF: End[] = [['carving', 'driftwood and brass'], ['water', 'river stones'], ['far', 'feathers'], ['how', 'old cogs'], ['sound', 'leftover bells'], ['company', 'red cloth']];
const MEANT_FOR: End[] = [['company', 'two'], ['company', 'somebody who is not here yet'], ['far', 'a very small giant'], ['water', 'a frog who has everything'], ['sound', 'listening'], ['how', 'no reason yet'], ['carving', 'sharpening your teeth on']];
/** After something it does: when does it do it? These are the things a made thing can notice. */
const NOTICES: End[] = [['company', 'when somebody comes near'], ['water', 'when a ring crosses the pond'], ['sound', 'when a tail comes down'], ['how', 'when you touch it'], ['far', 'at night'], ['carving', 'all the time']];
const VERBS = ['plays a low note', 'plays a note', 'lights up', 'hums', 'glows', 'hops', 'spins', 'sways', 'spits', 'puffs', 'opens', 'sings', 'rings', 'plays', 'whistles', 'jumps', 'turns', 'dances'];
/** Island phrases use only what an island file can really hold: land, sky, weight, wind, weather, water, trees. */
const LANDS: End[] = [['water', 'the rain falls up'], ['far', 'you can jump over the trees'], ['how', 'everything falls sideways'], ['sound', 'the wind never stops'], ['carving', 'every tree is a mushroom'], ['company', 'it is always lantern time'], ['far', 'the ground is a cloud'], ['water', 'the bubbles go up and the snow goes sideways']];
const LAND_WITH: End[] = [['far', 'crystal trees and a lot of stars'], ['water', 'a pond in the middle and nothing else'], ['company', 'lanterns falling like snow'], ['sound', 'a wind you can hear'], ['how', 'half the usual gravity'], ['carving', 'one tree and plenty of bark']];

const STARTS: Partial<Record<ComposeKind, End[]>> = {
  thing: [['how', 'a small machine that spins a brass cog'], ['sound', 'a bell that rings when a tail comes down'], ['company', 'a bench for two that glows at night'], ['water', 'a frog that spits when a ring crosses the pond'], ['far', 'a kite with a long tail that sways'], ['carving', 'a stool with five legs']],
  hat: [['company', 'a hat with a frog on top'], ['how', 'a hat with a brass cog that spins'], ['water', 'a hat with a blue cloud on top'], ['sound', 'a hat with three bells'], ['far', 'a very tall hat that glows at night'], ['carving', 'a teapot with a bite out of it']],
  wish: [['company', 'a bridge that remembers who crossed it'], ['sound', 'a door that opens on the last note'], ['how', 'a clock that only knows dusk'], ['water', 'a fish who is afraid of water'], ['far', 'a ladder that is one rung too short'], ['carving', 'a log three beavers long']],
  isle: [['water', 'an island where the rain falls up'], ['far', 'an island where you can jump over the trees'], ['how', 'an island where everything falls sideways'], ['company', 'an island where it is always lantern time'], ['sound', 'an island where the wind never stops'], ['carving', 'an island where every tree is a mushroom']],
  tell: [['how', 'how does this work?'], ['sound', 'pick a gap and offer me a log for it'], ['company', 'what would you change here?'], ['carving', 'make me a hat that glows at night'], ['far', 'tell me the oddest thing you can see'], ['water', 'when should i slap next?']],
};
const LONGEST_IDEA = 110;
/** "spins and spits when" for several of them: "spin and spit when". */
const plural = (clause: string): string => clause.replace(/^(\w+)s\b/, '$1').replace(/^(\w+ and \w+)s\b/, '$1');
const ALL_NOUNS = Object.values(NOUNS).flatMap((n) => n.words.map((w) => [w, n] as const)).sort((a, b) => b[0].length - a[0].length);

function finish(kind: ComposeKind, typed: string, scene: Scene, taste: Taste): string | null {
  const text = typed.toLowerCase();
  // What friends say to each other is theirs.
  if (kind === 'chat' || text.length !== typed.length || text.length > LONGEST_IDEA || /[.!?\n]\s*$/.test(text)) return null;
  const leans = taste.leans(), rank = (l: Leaning | null) => { const i = l ? leans.indexOf(l) : -1; return i < 0 ? 9 : i; };
  // Same words, same answer, so a suggestion never changes under your fingers.
  const sorted = (list: End[], key: string) => [...list].sort((a, b) => rank(a[0]) - rank(b[0]) || (hashString(key + a[1]) >>> 0) - (hashString(key + b[1]) >>> 0)).map((e) => e[1]);
  const rest = (options: string[]): string | null => { const hit = options.find((o) => o.startsWith(text) && o.length > text.length); return hit ? hit.slice(text.length) : null; };

  const spot = SPOTS.find((s) => scene.near.some((n) => n.empty && (n.id === s.id || n.id === `spot-${s.id}`)));
  const here = kind === 'thing' && spot ? (AT_SPOTS[spot.id] ?? []).map(([l, , w]): End => [l, w]) : [];
  const starts = [...sorted(here, 'here'), ...sorted(STARTS[kind] ?? [], kind)];
  if (!text.trim()) return starts[0] ?? null;
  const begun = rest(starts);
  if (begun) return begun;

  const land = kind === 'isle', dreamy = kind === 'wish' || kind === 'tell';
  const nounIn = (before: string): Noun => ALL_NOUNS.map(([w, n]) => ({ n, at: [...before.matchAll(new RegExp(`\\b${w}s?\\b`, 'g'))].pop()?.index ?? -1 })).filter((m) => m.at >= 0).sort((a, b) => b.at - a.at)[0]?.n ?? ANYTHING;
  const ends = (join: string, before: string): string[] => {
    const n = nounIn(before);
    if (join === 'where') return sorted(LANDS, before);
    if (join === 'with') return sorted(land ? LAND_WITH : (n.with ?? ANYTHING.with!), before);
    if (join === 'made of') return sorted(MADE_OF, before);
    if (join === 'for') return sorted(MEANT_FOR, before);
    if (join === 'when') return sorted(NOTICES.filter(([, w]) => w.startsWith('when ')).map(([l, w]): End => [l, w.slice(5)]), before);
    if (ALL_NOUNS.some(([w]) => before.trimEnd().endsWith(`${w}s`)) && !/\b(a|an|one) \S+$/.test(before.trimEnd())) return sorted(n.that, before).map(plural);
    return dreamy ? [...sorted(n.dream, before), ...sorted(n.that, before)] : sorted(n.that, before);
  };

  // "a chair that", "a chair that rem": finish the clause.
  const joins = [...text.matchAll(/\b(that|who|which|with|made of|for|when|where)(?=\s|$)/g)];
  for (const [i, join] of joins.entries()) {
    const upTo = text.slice(0, join.index! + join[0].length), before = text.slice(0, join.index!).trimEnd();
    // A later "who" or "with" only starts something new straight after a thing: "a hat with a frog that".
    if (i && join[0] !== 'when' && !ALL_NOUNS.some(([w]) => before.endsWith(` ${w}`) || before.endsWith(` ${w}s`))) continue;
    const found = rest(ends(join[0], before).map((e) => `${upTo} ${e}`));
    if (found) return found;
    // It already does something. Say when, unless they have.
    const after = text.slice(upTo.length).trim();
    if (!land && /^(that|who|which)$/.test(join[0]) && !/\b(when|at night|all the time)\b/.test(after)) {
      const verb = VERBS.find((v) => after === v || after.startsWith(`${v} `) && !after.slice(v.length + 1).includes(' '));
      const more = verb && rest(sorted(NOTICES, before).map((w) => `${upTo} ${verb} ${w}`));
      if (more) return more;
    }
  }
  if (joins.length) return null;

  // Nothing joined on yet: finish the name of the thing, then give it something to do.
  const joined = (stem: string): string[] => (land ? ends('where', stem).map((e) => `${stem} where ${e}`) : [...ends('that', stem).map((e) => `${stem} that ${e}`), ...(['with', 'made of', 'for'] as Join[]).flatMap((j) => ends(j, stem).map((e) => `${stem} ${j} ${e}`))]);
  if (land) { const m = text.match(/^(.*\b(?:island|isle|place|world|town|hill|lake))\b/); return m ? rest(joined(m[1]!)) : null; }
  for (const [w] of ALL_NOUNS) { const m = text.match(new RegExp(`^(.*\\b${w}s?)(?=\\s|$)`)); if (m) return rest(joined(m[1]!)); }
  const word = text.match(/(?:^|\s)([a-z]{2,})$/)?.[1];
  if (word && /\s/.test(text)) for (const [w] of [...ALL_NOUNS].sort((a, b) => a[0].length - b[0].length)) if (w.startsWith(word)) { const stem = text.slice(0, text.length - word.length) + w; return rest(joined(stem)); }
  return null;
}

// ---- Getting to know each other ----
// Three small games, never a form. The light drops three things at your feet and you may pick one up. Walking off is a fine answer.

export interface IntroAnswer { id: string; /** What to pick up. */ thing: Thing; /** What the light says when you do. */ says: string; /** Hand this to Taste.saw(). */ event: string }
export interface IntroQuestion { id: string; /** What the light says as it lets go of them. */ ask: string; /** If you leave them lying there. */ left: string; answers: [IntroAnswer, IntroAnswer, IntroAnswer] }

const thing = (name: string, parts: Thing['parts'], habits: Thing['habits'] = []): Thing => ({ v: 1, kind: 'thing', name, parts, habits });
export const INTRO: readonly IntroQuestion[] = [
  {
    id: 'yours', ask: 'I brought three things. Pick the one you like.', left: 'I will keep them, then. My house has room.',
    answers: [
      { id: 'cog', event: 'pick:cog', says: 'It is missing a tooth. You had noticed.', thing: thing('A cog', [
        { s: 'ring', p: [0, 0.05, 0], z: [0.3, 0.07, 0.3], c: '#c98a3a', m: 'brass' },
        ...[0, 1, 2, 3, 4, 5, 6].map((i) => { const a = (i / 8) * Math.PI * 2; return { s: 'block' as const, p: [Math.round(Math.cos(a) * 160) / 1000, 0.05, Math.round(Math.sin(a) * 160) / 1000] as [number, number, number], z: [0.07, 0.06, 0.06] as [number, number, number], r: [0, -i * 45, 0] as [number, number, number], c: '#d79a45', m: 'brass' as const }; }),
        { s: 'rod', p: [0, 0.05, 0], z: [0.26, 0.04, 0.04], c: '#a86f2c', m: 'brass' },
      ], [{ on: 'touch', do: 'spin', n: 0.6 }]) },
      { id: 'shell', event: 'pick:shell', says: 'Hold it to your ear. That is only the creek.', thing: thing('A shell', [
        { s: 'ball', p: [0, 0.1, 0], z: [0.24, 0.2, 0.18], c: '#e9cdb4', m: 'clay' }, { s: 'ball', p: [0.1, 0.14, 0], z: [0.16, 0.15, 0.14], c: '#dcae92', m: 'clay' }, { s: 'ball', p: [0.17, 0.17, 0], z: [0.1, 0.1, 0.09], c: '#cf957a', m: 'clay' }, { s: 'cone', p: [0.23, 0.2, 0], z: [0.06, 0.09, 0.06], r: [0, 0, -60], c: '#b97a63', m: 'clay' }, { s: 'cup', p: [-0.09, 0.09, 0.02], z: [0.15, 0.1, 0.13], r: [0, 0, 80], c: '#f6e3d2', m: 'clay' },
      ], [{ on: 'touch', do: 'note', n: 62 }]) },
      { id: 'feather', event: 'pick:feather', says: 'Whoever dropped it was a long way up.', thing: thing('A feather', [
        { s: 'leaf', p: [0, 0.22, 0], z: [0.13, 0.36, 0.03], r: [0, 0, -12], c: '#dfe4ee', m: 'leaf' }, { s: 'leaf', p: [0.03, 0.31, 0.01], z: [0.08, 0.2, 0.03], r: [0, 0, -16], c: '#4d6a86', m: 'leaf' }, { s: 'rod', p: [-0.045, 0.06, 0], z: [0.014, 0.14, 0.014], r: [0, 0, -14], c: '#efe6d2', m: 'wood' },
      ], [{ on: 'always', do: 'sway', n: 0.4 }]) },
    ],
  },
  {
    id: 'awake', ask: 'One of these kept me awake. Pick one to guess.', left: 'You are right. It was the pond.',
    answers: [
      { id: 'twig', event: 'pick:chewed twig', says: 'It smelled of fresh wood. I had to get up twice.', thing: thing('A chewed twig', [
        { s: 'rod', p: [-0.1, 0.05, 0], z: [0.16, 0.085, 0.085], c: '#8a5a34', m: 'bark' }, { s: 'rod', p: [0.1, 0.05, 0], z: [0.16, 0.08, 0.08], c: '#8a5a34', m: 'bark' }, { s: 'rod', p: [0, 0.05, 0], z: [0.12, 0.04, 0.04], c: '#e3bd84', m: 'wood' }, { s: 'cone', p: [0.21, 0.05, 0], z: [0.075, 0.09, 0.075], r: [0, 0, -90], c: '#e3bd84', m: 'wood' }, { s: 'cone', p: [-0.21, 0.05, 0], z: [0.08, 0.09, 0.08], r: [0, 0, 90], c: '#e3bd84', m: 'wood' },
      ]) },
      { id: 'bell', event: 'pick:bell', says: 'It was not even ringing. It was thinking about it.', thing: thing('A small bell', [
        { s: 'cup', p: [0, 0.12, 0], z: [0.22, 0.18, 0.22], r: [180, 0, 0], c: '#e0a53a', m: 'brass' }, { s: 'ring', p: [0, 0.24, 0], z: [0.08, 0.03, 0.08], r: [90, 0, 0], c: '#b67d28', m: 'brass' }, { s: 'ball', p: [0, 0.035, 0], z: [0.06, 0.06, 0.06], c: '#8a5a22', m: 'brass' },
      ], [{ on: 'touch', do: 'note', n: 78 }, { on: 'touch', do: 'sway', n: 0.6 }]) },
      { id: 'string', event: 'pick:red string', says: 'There is somebody on the other end. There usually is.', thing: thing('A knot of red string', [
        { s: 'ring', p: [-0.08, 0.06, 0], z: [0.15, 0.04, 0.11], r: [0, 0, 14], c: '#c9402f', m: 'cloth' }, { s: 'ring', p: [0.08, 0.06, 0], z: [0.15, 0.04, 0.11], r: [0, 0, -14], c: '#c9402f', m: 'cloth' }, { s: 'ball', p: [0, 0.055, 0], z: [0.07, 0.06, 0.07], c: '#a93224', m: 'cloth' }, { s: 'rod', p: [0.03, 0.02, 0.12], z: [0.025, 0.025, 0.18], r: [0, 14, 0], c: '#c9402f', m: 'cloth' }, { s: 'rod', p: [-0.05, 0.02, 0.1], z: [0.025, 0.025, 0.14], r: [0, -24, 0], c: '#c9402f', m: 'cloth' },
      ]) },
    ],
  },
  {
    id: 'rain', ask: 'Say it rains. Pick what you would take.', left: 'Nothing. Good. It is only water.',
    answers: [
      { id: 'leaf', event: 'pick:wide leaf', says: 'Wide enough for two. I checked.', thing: thing('A wide leaf', [
        { s: 'leaf', p: [0, 0.3, 0], z: [0.44, 0.03, 0.4], r: [8, 0, 0], c: '#6f9a37', m: 'leaf' }, { s: 'leaf', p: [0.02, 0.315, 0.03], z: [0.28, 0.02, 0.26], r: [8, 40, 0], c: '#8bb24a', m: 'leaf' }, { s: 'rod', p: [0, 0.14, -0.02], z: [0.025, 0.28, 0.025], r: [-6, 0, 0], c: '#58752c', m: 'wood' },
      ], [{ on: 'always', do: 'sway', n: 0.25 }]) },
      { id: 'cup', event: 'pick:cup', says: 'For the drips. Every cup has its own note.', thing: thing('A cup', [
        { s: 'cup', p: [0, 0.09, 0], z: [0.18, 0.18, 0.18], c: '#7f9fa6', m: 'clay' }, { s: 'ring', p: [0.11, 0.1, 0], z: [0.1, 0.025, 0.1], r: [90, 0, 0], c: '#6d8d94', m: 'clay' }, { s: 'ring', p: [0, 0.17, 0], z: [0.19, 0.02, 0.19], c: '#e9dcc0', m: 'clay' },
      ], [{ on: 'touch', do: 'note', n: 71 }]) },
      { id: 'boot', event: 'pick:leaky boot', says: 'It has a hole. So you were planning to get wet.', thing: thing('A leaky boot', [
        { s: 'rod', p: [-0.05, 0.18, 0], z: [0.13, 0.22, 0.14], c: '#8a4f2c', m: 'cloth' }, { s: 'egg', p: [0.04, 0.06, 0], z: [0.27, 0.12, 0.14], c: '#7c4526', m: 'cloth' }, { s: 'ring', p: [-0.05, 0.285, 0], z: [0.16, 0.035, 0.17], c: '#c9a26a', m: 'cloth' }, { s: 'ball', p: [0.13, 0.085, 0.045], z: [0.045, 0.045, 0.045], c: '#241812', m: 'cloth' }, { s: 'block', p: [0.03, 0.012, 0], z: [0.28, 0.024, 0.13], c: '#4a2f1f', m: 'wood' },
      ], [{ on: 'touch', do: 'spit', n: 0.4 }]) },
    ],
  },
];
/** Every thing it knows how to finish a sentence about, for anyone writing word lists. */
export const finishable = (): string[] => ALL_NOUNS.map(([w]) => w);
