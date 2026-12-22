// Words in, a whole small world out. Each idea below knows one way people talk about a place and what it changes.
import { plainIsle, readIsle } from './isle.ts';
import type { Isle, Placed } from './isle.ts';
import { COLOURS, dice, measure, meant, shift, sketch } from './sketch.ts';
import { withSpring } from './spring.ts';

export interface Dream { isle: Isle; got: string[]; missed: string[]; surprise: string }

type Part = 'shape' | 'size' | 'height' | 'ground' | 'hour' | 'tint' | 'stars' | 'gravity' | 'wind' | 'mist' | 'falls' | 'way' | 'amount' | 'level' | 'water' | 'kind' | 'leaf' | 'count' | 'things';
interface Making { isle: Isle; r: () => number; /** What the words have settled, so nothing else moves it. */ set: Set<Part>; /** A new island, not a change to one. */ fresh: boolean; bare: boolean; /** Things put there just now. */ added: Set<string> }
/** `do` may say no, when the words turn out to mean nothing here. */
interface Idea { like: string; says: RegExp; do(m: Making, hit: RegExpExecArray): void | false }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pick = <T>(list: readonly T[], r: () => number): T => list[Math.floor(r() * list.length) % list.length]!;
const mark = (m: Making, ...parts: Part[]) => { for (const p of parts) m.set.add(p); };

/* ---------- small verbs ---------- */

const shape = (m: Making, s: Isle['land']['shape'], height?: number, size?: number) => { m.isle.land.shape = s; mark(m, 'shape'); if (height !== undefined && !m.set.has('height')) { m.isle.land.height = height; mark(m, 'height'); } if (size !== undefined && m.fresh && !m.set.has('size')) m.isle.land.size = size; };
const size = (m: Making, v: number) => { m.isle.land.size = Math.round(clamp(v, 14, 70)); mark(m, 'size'); };
const height = (m: Making, v: number) => { m.isle.land.height = Math.round(clamp(v, 1, 40) * 10) / 10; mark(m, 'height'); };
const ground = (m: Making, c: string) => { m.isle.land.color = c; mark(m, 'ground'); };
const hour = (m: Making, v: number) => { m.isle.sky.hour = v; mark(m, 'hour'); };
const tint = (m: Making, c: string) => { m.isle.sky.tint = c; mark(m, 'tint'); };
const stars = (m: Making, v: number) => { m.isle.sky.stars = clamp(v, 0, 1); mark(m, 'stars'); };
const pull = (m: Making, v: number) => { m.isle.air.gravity = clamp(v, 0.15, 2); mark(m, 'gravity'); };
const wind = (m: Making, v: number) => { m.isle.air.wind = clamp(v, 0, 2); mark(m, 'wind'); };
const mist = (m: Making, v: number) => { m.isle.air.mist = clamp(v, 0, 1); mark(m, 'mist'); };
const falls = (m: Making, what: Isle['falls']['what'], amount = 0.55) => { m.isle.falls.what = what; mark(m, 'falls'); if (!m.set.has('amount')) m.isle.falls.amount = amount; if (!m.set.has('way')) m.isle.falls.way = what === 'bubbles' || what === 'lanterns' ? 'up' : 'down'; };
const way = (m: Making, w: Isle['falls']['way']) => { m.isle.falls.way = w; mark(m, 'way'); };
const much = (m: Making, v: number) => { m.isle.falls.amount = clamp(v, 0, 1); mark(m, 'amount'); };
const level = (m: Making, v: number) => { m.isle.water.level = clamp(v, -3, 12); mark(m, 'level'); };
const water = (m: Making, c: string) => { m.isle.water.color = c; mark(m, 'water'); };
const trees = (m: Making, kind: Isle['trees']['kind'], color?: string, count?: number) => { m.isle.trees.kind = kind; mark(m, 'kind'); if (color && !m.set.has('leaf')) m.isle.trees.color = color; if (!m.set.has('count') && (count !== undefined || m.isle.trees.count === 0)) m.isle.trees.count = count ?? 14; };
const count = (m: Making, v: number) => { m.isle.trees.count = Math.round(clamp(v, 0, 60)); mark(m, 'count'); };
/** A mood colours the sky and the air. Only a new island lets it choose the land too. */
const mood = (m: Making, h: number, t: string, w: number, f: number) => { if (!m.set.has('hour')) hour(m, h); if (!m.set.has('tint')) tint(m, t); if (!m.set.has('wind')) wind(m, w); if (!m.set.has('mist')) mist(m, f); };

/* ---------- colours ---------- */

const PALETTE = COLOURS, HUES = Object.keys(PALETTE).join('|');
const SKY = 'sky|skies|light|sunset|sunrise|dawn|dusk|clouds?|air|mist|fog|moon', WET = 'water|sea|lake|pond|river|ocean|waves?|lagoon|tide|streams?', LAND = 'grass|land|ground|hills?|moss|sand|earth|fields?|meadows?|mountains?|soil|island|isle|cliffs?|rocks?|heather', LEAF = 'trees?|leaf|leaves|forest|woods?|blossoms?|pines?|willows?|mushrooms?|crystals?|branches|canopy';
/** Light over a whole world wants a breath of colour, not a bucket of it. */
const wash = (c: string) => { const n = (i: number) => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.5 + 255 * 0.5).toString(16).padStart(2, '0'); return `#${n(1)}${n(3)}${n(5)}`; };
const paintPart = (m: Making, thing: string, c: string): void => {
  if (new RegExp(`^(?:${SKY})$`).test(thing)) tint(m, wash(c));
  else if (new RegExp(`^(?:${WET})$`).test(thing)) water(m, c);
  else if (new RegExp(`^(?:${LEAF})$`).test(thing)) { m.isle.trees.color = c; mark(m, 'leaf'); }
  else ground(m, c);
};

/* ---------- what the words can mean ---------- */

const ideas: Idea[] = [];
const idea = (like: string, says: string, act: Idea['do']) => { ideas.push({ like, says: new RegExp(`\\b(?:${says})\\b`), do: act }); };

// Undoing comes first, so that "no trees" is never heard as "trees".
idea('nothing falls', 'nothing falls(?: from the sky)?|no (?:rain|snow|weather|falling \\w+)|never rains?|it never rains|dry weather|without (?:rain|snow|weather)|stop the (?:rain|snow)', (m) => { falls(m, 'nothing', 0); });
idea('no trees', '(?:no|without|not a single|zero|remove the|take away the) trees|treeless|bare of trees|no leaves', (m) => { trees(m, 'none', undefined, 0); count(m, 0); });
idea('no wind', '(?:no|without|not a breath of) wind|windless|dead calm', (m) => wind(m, 0));
idea('no mist', '(?:no|without) (?:mist|fog)|crisp|clear air|very clear|you can see for ever', (m) => mist(m, 0));
idea('no stars', '(?:no|without) stars|starless', (m) => stars(m, 0));
idea('no water', '(?:no|without|hardly any) (?:water|sea|lake)|the (?:water|sea|lake) (?:has|is) (?:gone|left|dried up|drained)|dried up|drained|low tide|tide is out', (m) => level(m, -3));
idea('no gravity', '(?:no|without|hardly any|almost no|very little) gravity|weightless|zero gravity', (m) => pull(m, 0.15));
idea('nothing else', 'nothing else|and that is all|thats all|that is it|just that|nothing more|empty|almost empty', (m) => { m.bare = true; if (m.fresh && !m.set.has('count')) { trees(m, 'none', undefined, 0); m.set.delete('kind'); } if (m.fresh && !m.set.has('falls')) m.isle.falls.what = 'nothing'; });

// Directions, before the things that fall.
idea('falls upwards', '(?:falls?|falling|fall|rains?|raining|snows?|snowing|drifts?|goes|going|flows?|blows?)(?: \\w+)? ?(?:upwards?|up into the sky|up|skywards?|the wrong way|backwards|home)|upwards|upside down|topsy turvy|wrong way up|(?:out of|from) the ground|turn the weather round', (m, h) => { way(m, 'up'); keepHalf(m, h[0]); if (/upside|topsy/.test(h[0]) && !m.set.has('gravity')) pull(m, 0.45); });
idea('falls sideways', '(?:falls?|falling|rains?|raining|snows?|snowing|blows?|goes) ?(?:sideways|sidewards|across|past you)|sideways', (m, h) => { way(m, 'sideways'); keepHalf(m, h[0]); if (!m.set.has('wind')) wind(m, 1.3); });
idea('straight down', 'straight down|downwards', (m) => way(m, 'down'));
/** `rains upwards` is a direction and also a kind of weather. */
function keepHalf(m: Making, hit: string): void { if (/rain/.test(hit)) falls(m, 'rain', 0.7); else if (/snow/.test(hit)) falls(m, 'snow', 0.6); }

// Whole pictures.
idea('sail between the trees', '(?:sail|row|swim|paddle|float|boats? (?:go|goes|sail|sails)|drift)(?: \\w+){0,2} (?:between|among|through|under|past)(?: \\w+){0,2} (?:trees|trunks|branches|forest|woods?|leaves)', (m) => { shape(m, 'scatter'); level(m, 4.2); if (!m.set.has('count')) count(m, 34); });
idea('drowned trees', '(?:drowned|sunken|flooded|underwater|half drowned) (?:trees|forest|woods?|orchard|garden)|trees (?:in|standing in|up to their \\w+ in) (?:the )?water|the forest (?:is )?flooded', (m) => { level(m, 4); if (m.fresh && !m.set.has('shape')) shape(m, 'scatter'); if (!m.set.has('count')) count(m, 32); });
idea('the wrong weather', '(?:in )?(?:the|all the) wrong (?:weather|season)|wrong weather|weather (?:is )?(?:all )?wrong|every weather at once|confused weather', (m) => { const [what, h, kind, leaf] = pick([['snow', 0.02, 'blossom', '#e8a0b4'], ['bubbles', 0.92, 'pine', '#3f7a5c'], ['petals', 0.72, 'pine', '#335f52'], ['stars', 0.05, 'broad', '#6d9a3a']] as const, m.r); falls(m, what, 0.6); if (!m.set.has('hour')) hour(m, h); if (m.fresh) trees(m, kind, leaf); });
idea('under the sea', 'under the (?:sea|water|lake|waves)|underwater|at the bottom of the (?:sea|lake|ocean)|sea ?bed', (m) => { falls(m, 'bubbles', 0.6); way(m, 'up'); pull(m, 0.35); tint(m, '#a8dce4'); mist(m, 0.85); });
idea('an oasis', 'oasis', (m) => { shape(m, 'ring', 2, 26); ground(m, '#d9b878'); water(m, '#37a9a2'); trees(m, 'broad', '#5f9a3c', 6); count(m, 6); hour(m, 0.04); });
idea('a volcano', 'volcano|volcanic|crater', (m) => { shape(m, 'spire', 26); ground(m, '#5a4a4c'); falls(m, 'lanterns', 0.4); way(m, 'up'); tint(m, '#ffd2b8'); });
idea('a desert', 'deserts?|dunes?|sandy|sahara|sand everywhere|a beach|beach(?:es)?', (m) => { ground(m, '#dcbc80'); if (!m.set.has('height')) height(m, 3); if (!m.set.has('kind') && m.fresh) { trees(m, 'broad', '#8a9a4a', 4); m.isle.trees.count = 4; } if (!m.set.has('mist')) mist(m, 0.12); });
idea('a jungle', 'jungle|rainforest|overgrown|tropical', (m) => { trees(m, 'broad', '#3f8a3c'); count(m, 48); ground(m, '#4f8a3a'); mist(m, 0.6); });
idea('a swamp', 'swamps?|marsh(?:es)?|marshy|bog|boggy|mire|wetlands?|fen', (m) => { level(m, 0.7); trees(m, 'willow', '#7a8a4a'); if (!m.set.has('mist')) mist(m, 0.85); if (!m.set.has('height')) height(m, 2); ground(m, '#5f7440'); water(m, '#4a6f58'); });
idea('a forest', '(?:deep |thick |dark |old |big )?(?:forests?|woods|woodland|thicket|wood)', (m, h) => { if (!m.set.has('kind') && m.isle.trees.kind === 'none') trees(m, 'broad', '#4f8a34'); count(m, 44); if (/dark/.test(h[0]) && !m.set.has('hour')) hour(m, 0.6); });
idea('an orchard', 'orchards?|apple trees|fruit trees', (m) => { trees(m, 'broad', '#7fa03c'); count(m, 22); if (!m.set.has('height')) height(m, 3); });
idea('a meadow', 'meadows?|fields?|pasture|lawn|prairie|plains?', (m) => { height(m, 2); if (!m.set.has('ground')) ground(m, '#86a648'); if (!m.set.has('count') && m.fresh) count(m, 5); });
idea('a garden', 'gardens?|flower ?beds?|allotment|rice fields?|paddies', (m) => { shape(m, 'terrace', 7); if (!m.set.has('kind') && m.fresh) trees(m, 'blossom', '#e8a6b4'); if (!m.set.has('ground')) ground(m, '#7aa045'); });
idea('a moor', 'moors?|moorland|heath|heather', (m) => { ground(m, '#8a6a8c'); if (!m.set.has('height')) height(m, 5); if (m.fresh && !m.set.has('count')) count(m, 3); if (!m.set.has('mist')) mist(m, 0.6); if (!m.set.has('wind')) wind(m, 1); });

// The land.
idea('a ring', 'rings?|atoll|lagoons?|doughnut|donut|(?:a |with a )?hole in the middle|hollow(?: in the middle)?|circle of land|lake in the middle|pond in the middle', (m) => shape(m, 'ring'));
idea('a pond', '(?:a |one |small |little )*ponds?', (m) => { shape(m, 'ring', 2); if (m.fresh && !m.set.has('size')) size(m, 20); if (!m.set.has('wind')) wind(m, 0.1); });
idea('a tower of rock', 'spires?|towers? of (?:rock|stone)|needles?|pillars?|pinnacle|(?:tall|high|steep|giant|huge|single)? ?(?:mountains?|peaks?|summit)|cliffs?|crag', (m) => shape(m, 'spire', 24));
idea('scattered islands', 'scattered|islets|archipelago|(?:broken|lots of|many|hundreds of|little) (?:islands|bits|pieces)|stepping stones|bits of land|crumbs|in pieces|broken up|shattered', (m) => shape(m, 'scatter'));
idea('a cove', 'crescents?|coves?|bays?|harbou?rs?|horseshoe|shaped like a (?:moon|smile|banana)|half moon|sheltered', (m) => shape(m, 'crescent'));
idea('terraces', 'terraces?|terraced|giant steps|big steps|stairs|staircase|steps', (m) => shape(m, 'terrace', 9));
idea('floating in the sky', '(?:floating|hangs?|hanging|flying|up) (?:\\w+ )?in the (?:sky|air|clouds)|floating (?:islands?|land|rocks?)|sky island|above the clouds|on a cloud|in the clouds|made of clouds?|(?:island|land) of clouds?|cloud island', (m) => { shape(m, 'cloud'); if (!m.set.has('ground') && m.fresh) ground(m, '#9fb98a'); if (!m.set.has('mist')) mist(m, 0.55); });
idea('a round hill', 'round|hills?|hilly|mounds?|knoll|hump|whale back', (m) => { shape(m, 'round', 8); });
idea('flat', 'flat|level ground|low lying|pancake', (m) => height(m, 1.2));
idea('very tall', 'very tall|tall(?:er)?|high(?:er)? (?:up|ground|land)|towering|sky high', (m) => height(m, m.fresh ? 26 : m.isle.land.height * 1.6 + 2));
idea('huge', 'huge|enormous|giant island|vast|gigantic|massive|big island|big|bigger|large|larger|wide open|endless', (m, h) => size(m, /er$/.test(h[0]) ? m.isle.land.size * 1.35 : 60));
idea('tiny', '(?:very )?(?:tiny|small|little|teeny|pocket sized|miniature)(?: island)?|smaller|just big enough|room for (?:one|two)|no bigger than \\w+(?: \\w+)?', (m, h) => size(m, /smaller/.test(h[0]) ? m.isle.land.size * 0.7 : 17));
idea('rocky', 'rocky|stony|made of stone|all stone|stone|slate|bare rock', (m) => { ground(m, '#8d8c84'); if (m.fresh && !m.set.has('count')) count(m, 4); });
idea('mossy', 'mossy|moss|covered in moss|green and soft', (m) => { ground(m, '#6d8f35'); });
idea('snowy ground', 'snowy|snow covered|covered in snow|frozen|icy|arctic|polar|glacier|iceberg|ice', (m) => { ground(m, '#e4ecee'); water(m, '#5f9fb8'); if (!m.set.has('falls')) falls(m, 'snow', 0.4); if (!m.set.has('kind') && m.fresh) trees(m, 'pine', '#4f7f74'); });

// What falls.
idea('falling stars', '(?:falling|shooting) stars|stars (?:fall|falling|come down|rain down)|meteors?|star ?fall|raining stars|starlight falls', (m) => { falls(m, 'stars', 0.45); if (!m.set.has('hour')) hour(m, 0.7); if (!m.set.has('stars')) stars(m, 0.9); });
idea('snow', 'snow(?:s|ing|fall|flakes?)?|blizzard|flurries', (m) => { falls(m, 'snow', 0.55); });
idea('rain', 'rain(?:s|ing|y|drops?)?|drizzle|drizzling|showers?|downpour|pouring', (m, h) => falls(m, 'rain', /drizzl/.test(h[0]) ? 0.25 : /pour/.test(h[0]) ? 0.95 : 0.6));
idea('petals', 'petals?|confetti|flowers fall(?:ing)?|blossom (?:falls|falling|drifts|drifting)', (m) => falls(m, 'petals', 0.5));
idea('falling leaves', '(?:falling|golden|slow|drifting) leaves|leaves (?:fall|falling|drift|come down|blow)|leaves', (m) => falls(m, 'leaves', 0.5));
idea('bubbles', 'bubbles?|fizzy|soapy|foam', (m) => falls(m, 'bubbles', 0.5));
idea('lanterns', 'lanterns?|sky lanterns|paper lights|floating lights|lights (?:float|rise|drift)(?: up)?|fireflies|sparks|embers', (m) => falls(m, 'lanterns', 0.45));

// The sky.
idea('northern lights', 'northern lights|aurora|borealis', (m) => { hour(m, 0.72); tint(m, '#b8f0d8'); stars(m, 0.95); });
idea('storm', 'storm(?:s|y)?|thunder(?:s|y|storm)?|lightning|tempest|hurricane', (m) => { if (!m.set.has('falls')) falls(m, 'rain', 0.95); hour(m, 0.58); tint(m, '#b9c4d6'); wind(m, 1.8); mist(m, 0.55); });
idea('moonlight', 'moon(?:light|lit|s)?|full moon', (m) => { hour(m, 0.74); if (!m.set.has('stars')) stars(m, 0.8); });
idea('night', '(?:always |only |at |in the )*(?:night(?:time|s)?|midnight|bedtime)|after dark|in the dark|dark', (m) => { hour(m, 0.72); if (!m.set.has('stars')) stars(m, 0.75); });
idea('dawn', 'dawn|sunrise|daybreak|first light|early morning|mornings?|before breakfast|breakfast', (m) => hour(m, 0.92));
idea('dusk', '(?:always |just after |about to be )*(?:dusk|sunset|twilight|evenings?|blue hour|nightfall|supper ?time)|sun (?:goes|going) down|almost night', (m) => hour(m, 0.5));
idea('golden light', 'golden (?:light|hour|afternoon|sun)|late afternoon|afternoons?|low sun|long shadows', (m) => hour(m, 0.3));
idea('sunny', 'sunny|sunshine|sun|noon|midday|day ?time|bright|blue skies|summer day|the middle of the day|lighter|brighter', (m) => { hour(m, 0.04); if (!m.set.has('mist')) mist(m, 0.12); });
idea('stars', '(?:lots of |too many |a million |more )?stars|starry|starlit|milky way|constellations', (m) => { stars(m, 0.95); if (!m.set.has('hour') && m.isle.sky.hour < 0.45) hour(m, 0.68); });
idea('grey skies', 'overcast|cloudy|gr[ea]y (?:skies|sky|day)|dull|gloomy', (m) => { tint(m, '#d3d8de'); if (!m.set.has('mist')) mist(m, 0.5); });
idea('darker', 'darker|dimmer', (m) => hour(m, m.isle.sky.hour < 0.45 ? 0.55 : 0.72));

// The air.
idea('mist', '(?:thick |heavy |lots of |more )?(?:mist|fog|haze)(?:y|gy)?|misty|foggy|hazy|cannot see far|cant see far', (m, h) => mist(m, /thick|heavy|cannot|cant|more/.test(h[0]) ? 0.95 : 0.7));
idea('less mist', 'less (?:mist|fog)', (m) => mist(m, m.isle.air.mist * 0.4));
idea('a gale', 'gales?|very windy|blows? you (?:over|away)|howling|wild wind', (m) => wind(m, 2));
idea('windy', 'windy|windier|wind|breez(?:e|y)|gusts?|blustery|kites?', (m, h) => { wind(m, /breez/.test(h[0]) ? 0.8 : 1.4); });
idea('still', 'still|calm|calmer|quiet|silent|hushed|peaceful|not a breath', (m) => { wind(m, 0.05); });
idea('jump high', '(?:jump|leap|bounce|hop) (?:very |really |so |too )?(?:high(?:er)?|far|over the trees)|low gravity|light as a feather|bouncy|bouncing|everything floats|you (?:can )?(?:almost )?(?:float|fly)|floaty|less gravity|on the moon|moon gravity', (m) => pull(m, 0.35));
idea('too heavy to jump', 'high gravity|strong gravity|more gravity|heavy as lead|too heavy to jump|cannot jump|cant jump|everything is heavy', (m) => pull(m, 1.7));

// The water.
idea('high water', '(?:high|deep|rising|higher|more) (?:water|sea|tide)|water (?:is )?(?:high|rising|everywhere)|flood(?:s|ed|ing)?|drowned|sunken|sinking|submerged|mostly (?:sea|water)|all sea|high tide', (m, h) => level(m, m.fresh ? 4 : /higher|more|rising/.test(h[0]) ? m.isle.water.level + 2 : Math.max(4, m.isle.water.level)));
idea('lower the water', '(?:low|lower|less|shallower) (?:the )?(?:water|sea|tide)|drain', (m) => level(m, m.isle.water.level - 2));
idea('paddling water', 'paddling|ankle deep|knee deep|shallows?|puddles?', (m) => level(m, 1));
idea('a sea of milk', '(?:sea|lake|river|water|ocean)s? (?:of|like|made of|full of) (?:milk|cream|tea|coffee|ink|honey|soup|lemonade|custard|jam|wine|gold|silver|glass|chocolate|juice|mud|lava|fire)|lava|ink|tea|lemonade|honey', (m, h) => { const LIQUID: [RegExp, string][] = [[/milk|cream/, '#e6e2d4'], [/tea|coffee|mud|chocolate/, '#8a5a34'], [/ink/, '#23283f'], [/honey|gold/, '#d99a2f'], [/soup|lava|fire/, '#d9582c'], [/lemonade|juice|custard/, '#e3cc55'], [/jam|wine/, '#9c2f4a'], [/silver|glass/, '#a9c8d0']]; const c = LIQUID.find(([re]) => re.test(h[0])); if (c) water(m, c[1]); if (/lava|fire/.test(h[0]) && !m.set.has('tint')) tint(m, '#ffd2b8'); });
idea('warm water', 'warm (?:water|sea)|turquoise (?:water|sea)|coral|reef|tropical sea|paradise', (m) => water(m, '#2fb3a8'));
idea('cold water', 'cold (?:water|sea)|freezing water|icy water', (m) => water(m, '#3f7f9c'));

// Trees.
idea('one tree', '(?:only |just |a )?(?:one|single|lonely|lone|solitary) (?:\\w+ )?tree|a tree', (m) => { if (m.isle.trees.kind === 'none') trees(m, 'broad'); count(m, 1); });
idea('pine trees', 'pines?(?: trees?| forest)?|firs?(?: trees?)?|spruces?|conifers?|christmas trees?|needles underfoot', (m) => trees(m, 'pine', '#336f58'));
idea('blossom trees', '(?:cherry |apple |pink )?blossoms?(?: trees?)?|cherry trees?|magnolias?|in bloom', (m) => trees(m, 'blossom', '#eaa5b6'));
idea('willows', '(?:weeping )?willows?(?: trees?)?|trailing branches', (m) => trees(m, 'willow', '#8fae4a'));
idea('giant mushrooms', '(?:giant |huge |big |tall )?(?:mushrooms?|toadstools?|fungus|fungi)(?: trees| forest)?', (m) => trees(m, 'mushroom', '#c4553c'));
idea('crystal trees', '(?:trees (?:made )?of )?(?:crystals?|glass|ice)(?: trees| forest)|crystals?|gems?|quartz|glass trees', (m) => trees(m, 'crystal', '#9fc8ea'));
idea('oak trees', '(?:oak|maple|birch|beech|chestnut|apple|round|leafy)(?: trees?)|oaks?|maples?', (m) => trees(m, 'broad', '#5a9238'));
idea('more trees', '(?:more|lots of|many|so many|full of|covered in|thousands of) trees', (m) => { if (m.isle.trees.kind === 'none') trees(m, 'broad'); count(m, m.fresh ? 42 : m.isle.trees.count + 14); });
idea('fewer trees', '(?:fewer|less|a few|few|hardly any|two|three|four|five) trees', (m, h) => count(m, /two|three|four|five/.test(h[0]) ? { two: 2, three: 3, four: 4, five: 5 }[/two|three|four|five/.exec(h[0])![0]]! : m.fresh ? 4 : m.isle.trees.count * 0.5));

// Seasons and days.
idea('autumn', 'autumn(?:al)?|fall colou?rs|october|november|harvest', (m) => { if (!m.set.has('falls')) falls(m, 'leaves', 0.5); if (!m.set.has('kind') && m.fresh) trees(m, 'broad'); m.isle.trees.color = '#c9702c'; mark(m, 'leaf'); if (m.fresh && !m.set.has('ground')) ground(m, '#a58a42'); });
idea('winter', 'winter(?:y)?|december|january|february', (m) => { if (!m.set.has('falls')) falls(m, 'snow', 0.45); if (!m.set.has('ground')) ground(m, '#dfe8ea'); if (m.fresh && !m.set.has('kind')) trees(m, 'pine', '#4f7f74'); });
idea('spring', 'spring(?:time)?|april|easter', (m) => { if (!m.set.has('falls')) falls(m, 'petals', 0.35); if (m.fresh && !m.set.has('kind')) trees(m, 'blossom', '#f0b2c0'); if (!m.set.has('ground')) ground(m, '#86b04a'); });
idea('summer', 'summer(?:time|y)?|june|july|august|holidays?', (m) => { if (!m.set.has('hour')) hour(m, 0.06); if (!m.set.has('ground')) ground(m, '#8fae3f'); if (!m.set.has('water')) water(m, '#2f9f9a'); });
idea('halloween', 'halloween|haunted|spooky|creepy|scary|ghostly|eerie', (m) => { mood(m, 0.66, '#d8c4f0', 0.25, 0.9); if (m.fresh && !m.set.has('kind')) trees(m, 'willow', '#6f6a4a'); if (m.fresh && !m.set.has('ground')) ground(m, '#5b5f4c'); });

// Moods.
idea('lonely', 'lonely|alone|homesick|far away|at the end of the world|edge of the world|remote|nobody (?:goes|comes)|forgotten', (m) => { mood(m, 0.52, '#dfe6f4', 0.9, 0.55); if (m.fresh) { if (!m.set.has('size')) size(m, 19); if (!m.set.has('count')) count(m, 1); } });
idea('cosy', 'cosy|cozy|snug|homely|warm|warmer|safe|comfortable', (m) => { mood(m, 0.42, '#ffe2c0', 0.1, 0.35); if (m.fresh && !m.set.has('size')) size(m, 20); });
idea('dreamy', 'dream(?:y|like|s)?|soft focus|half asleep|sleepy|drowsy|lazy|slow', (m) => { mood(m, 0.94, '#ffe0ee', 0.12, 0.75); if (!m.set.has('gravity')) pull(m, 0.6); });
idea('cheerful', 'cheerful|happy|jolly|silly|playful|fun|joyful|friendly|ridiculous|daft', (m) => { mood(m, 0.02, '#fff2d8', 0.6, 0.1); if (!m.set.has('gravity')) pull(m, 0.65); });
idea('sad', 'sad|melancholy|miserable|crying|mourning|heartbroken|sorry', (m) => { mood(m, 0.56, '#c6d4ea', 0.3, 0.7); if (!m.set.has('falls')) falls(m, 'rain', 0.4); });
idea('angry', 'angry|furious|cross|raging|wild|fierce', (m) => { mood(m, 0.48, '#ffb8a4', 1.7, 0.3); if (!m.set.has('falls')) falls(m, 'rain', 0.9); if (!m.set.has('way')) way(m, 'sideways'); });
idea('secret', 'secret|hidden|hideaway|hiding place|nobody knows|mysterious|undiscovered', (m) => { if (m.fresh && !m.set.has('shape')) shape(m, 'ring'); if (!m.set.has('mist')) mist(m, 0.85); });
idea('ancient', 'ancient|very old|ruined|ruins|abandoned|prehistoric', (m) => { mood(m, 0.36, '#f0e6c8', 0.3, 0.6); if (m.fresh && !m.set.has('ground')) ground(m, '#6f8238'); if (m.fresh && !m.set.has('count')) count(m, 24); });
idea('cold', 'cold|colder|chilly|freezing|frosty', (m) => { if (!m.set.has('tint')) tint(m, '#d2e4ff'); if (!m.set.has('falls') && m.fresh) falls(m, 'snow', 0.25); });
idea('strange', 'strange|odd|weird|alien|another planet|other planet|space|mars|unearthly', (m) => { if (!m.set.has('tint')) tint(m, pick(['#ffc8b0', '#cdbcff', '#b8f0dc'], m.r)); if (!m.set.has('ground')) ground(m, pick(['#a85a4a', '#6a5fa0', '#4f8a8a'], m.r)); if (!m.set.has('gravity')) pull(m, 0.4); if (m.fresh && !m.set.has('kind')) trees(m, pick(['crystal', 'mushroom'] as const, m.r), pick(['#e0a04a', '#7fc8c0', '#c48ae0'], m.r)); });

// For people who cannot think of anything.
const BOLD: string[] = ['terraces of giant mushrooms, bubbles, low gravity', 'a cove at dusk, blossom trees, petals', 'a tall mountain at night, falling stars', 'floating in the sky at dawn, willows', 'scattered islands, high water, lanterns', 'a ring of crystal trees, snow falling up'];
const lean = (m: Making, words: string): void => { let t = ` ${words} `; for (const i of ideas) { const hit = i.says.exec(t); if (hit) { i.do(m, hit); t = t.replace(hit[0], ' '); } } };
idea('surprise me', 'surprise me|surprise|anything|whatever|you (?:choose|pick|decide)|no idea|dont know|dunno|dont mind|i cannot think|cant think', (m) => { lean(m, pick(BOLD, m.r)); });
idea('the opposite of today', '(?:the )?opposite(?: of (?:today|this|here|home|that))?|nothing like (?:home|here|this)', (m) => { if (m.fresh) { lean(m, pick(['snow falling up, noon', 'night, blossom trees, low gravity', 'a desert at dawn, falling stars'], m.r)); return; } hour(m, (m.isle.sky.hour + 0.5) % 1); if (m.isle.falls.what !== 'nothing') way(m, m.isle.falls.way === 'up' ? 'down' : 'up'); pull(m, m.isle.air.gravity < 0.8 ? 1.4 : 0.4); });
// How much of it. Last, so that thick fog is fog first.
idea('it rains heavily', 'heav(?:y|ily)|thick(?:ly)?|a lot of it|lots of it|non ?stop|never stops|all the time|constantly|harder', (m) => { if (m.isle.falls.what === 'nothing') return false; much(m, 0.95); });
idea('it snows gently', '(?:very )?(?:gentl[ey]|soft(?:ly)?|light(?:ly)?|a few|hardly|barely|now and then|slow(?:ly)?|every so often|one at a time)', (m) => { if (m.isle.falls.what === 'nothing') return false; much(m, 0.2); });

/** One example of everything it understands, for grey words and for tests. */
export const ISLE_IDEAS: readonly string[] = ideas.map((i) => i.like);

const HUSH = new Set('a an the it is its are be and or but with where when that which who there here this these those of in on at to for from by my your our his her their some any one all every each as so just only very really quite too also then than into onto over under up down out off through between among around about you we i me us they them he she can could would should will want wants like likes looks look feels feel make makes made put give gives have has had do does did not no never always island isle islands place places world land sky sea water tree trees grass air weather lake somewhere something someone somebody everything nothing everyone nobody people person beaver beavers full lots little bit more less much many most new same still ever even if because while after before please maybe perhaps kind sort end ends middle far away side sides edge other another turn turns turned goes go going come comes sit stand sits stands live lives grow grows falls fall falling long time house-like whole piece pieces really such what how today instead keep keeps please mostly choose chooses choice own around too most else then once again'.split(' '));
const ELEMENT = new RegExp(`^(?:${SKY}|${WET}|${LAND}|${LEAF})$`);

/* ---------- where things stand ---------- */

/** Good places to put something so that whoever steps off the boat sees it. */
function seat(isle: Isle, i: number, r: () => number): { at: [number, number, number]; yaw: number } {
  const S = isle.land.size, side = i % 2 ? -1 : 1, k = Math.floor((i + 1) / 2), near = () => (r() - 0.5) * 1.6;
  const looking = (x: number, z: number, tx: number, tz: number): { at: [number, number, number]; yaw: number } => ({ at: [round(x), 0, round(z)], yaw: round(Math.atan2(tx - x, tz - z) + (r() - 0.5) * 0.4) });
  switch (isle.land.shape) {
    case 'ring': { const a = 0.34 + side * k * (5 / S) * 1.4, R = S * 0.745; return looking(Math.cos(a) * R, Math.sin(a) * R, 0, S * 0.1); }
    case 'scatter': { const a = 0.5 + i * 2.1, d = i ? Math.max(2.2, S * 0.09) : 0; return looking(-S * 0.24 + Math.cos(a) * d + 1.2, -S * 0.02 + Math.sin(a) * d + 1.5, S * 0.16, S * 0.1); }
    case 'crescent': return looking(side * k * 4.6 + near(), -S * 0.475 - k * 0.4, 0, S);
    case 'cloud': return looking(side * k * 4.4 + near(), S * 0.14 - k * 1.2, 0, S);
    case 'spire': return looking(-side * (4.2 + k * 4.2), S * 0.66 - k * 1.6, 0, S * 1.5);
    // The way up from the boat wanders east, so the first thing stands just west of it.
    default: return looking(side > 0 ? -(2.6 + k * 4.3) + near() : S * 0.1 + 3.6 + k * 3.8 + near(), S * 0.5 - k * 2.2, 0, S * 1.5);
  }
}
const round = (v: number) => Math.round(v * 100) / 100 + 0;

/** Things come a little over life size, and a snail is still big enough to meet. */
function stand(m: Making, words: string, seed: number): string[] | null {
  if (m.isle.things.length >= 200) return null;
  const tall = meant(words)?.tall ?? 1, s = sketch(words, { kind: 'thing', size: clamp(0.85 + tall * 0.75, 0.9, 4), seed });
  if (!s) return null;
  const n = m.isle.things.filter((t) => t.id.startsWith('dream')).length, spot = seat(m.isle, n, m.r), box = measure(s.thing), wide = Math.max(box.max[0] - box.min[0], box.max[2] - box.min[2]), grow = Math.max(clamp(tall / 4, 1, 2.5), /\b(?:giant|huge|enormous|gigantic|massive)\b/.test(words) ? 2.4 : 1);
  const ids = new Set(m.isle.things.map((t) => t.id));
  let id = `dream-${n + 1}`;
  while (ids.has(id)) id += '-';
  const placed: Placed = { id, thing: s.thing, at: spot.at, yaw: spot.yaw, size: round(Math.min(grow, 10 / wide)) };
  m.isle.things.push(placed);
  m.added.add(id);
  mark(m, 'things');
  return s.missed;
}

/* ---------- one decision of its own ---------- */

interface Whim { needs: Part[]; line: string; do(m: Making): void }
/** Each line has to be true of what `do` did. */
const WHIMS: Whim[] = [
  { needs: ['falls'], line: 'The leaves fall upwards here. Nobody has told them.', do: (m) => { falls(m, 'leaves', 0.35); way(m, 'up'); } },
  { needs: ['falls'], line: 'A few lanterns drift up now and then. I do not ask.', do: (m) => falls(m, 'lanterns', 0.18) },
  { needs: ['falls'], line: 'I added bubbles. You can say no to bubbles.', do: (m) => falls(m, 'bubbles', 0.3) },
  { needs: ['things'], line: 'There is a bench facing the boat. Somebody will want it.', do: (m) => { stand(m, 'a wooden bench', 11); } },
  { needs: ['things'], line: 'There is a snail. It brought its own house.', do: (m) => { stand(m, 'a snail with a house on its back', 5); } },
  { needs: ['things'], line: 'There is a door. It does not go anywhere yet.', do: (m) => { stand(m, 'a round door', 8); } },
  { needs: ['things'], line: 'I put a duck on it. You can take the duck off.', do: (m) => { stand(m, 'a duck', 3); } },
  { needs: ['things'], line: 'I left a lantern by the landing, in case you are late.', do: (m) => { stand(m, 'a tall lantern that glows at night', 4); } },
  { needs: ['things'], line: 'There is a teapot. It puffs when you come near.', do: (m) => { stand(m, 'a teapot that puffs when you come near', 6); } },
  { needs: ['gravity'], line: 'You jump higher here than you mean to.', do: (m) => pull(m, 0.55) },
  { needs: ['leaf'], line: 'The leaves came out pink. I let them.', do: (m) => { m.isle.trees.color = '#dc8fa6'; mark(m, 'leaf'); } },
  { needs: ['leaf'], line: 'The leaves are blue. They seemed sure about it.', do: (m) => { m.isle.trees.color = '#5f86b8'; mark(m, 'leaf'); } },
  { needs: ['water'], line: 'The water came out the colour of tea. I kept it.', do: (m) => water(m, '#94683f') },
  { needs: ['ground'], line: 'The grass is purple. It was going to be green.', do: (m) => ground(m, '#84699a') },
  { needs: ['stars', 'hour'], line: 'It is late there. I turned the stars up.', do: (m) => { hour(m, 0.7); stars(m, 1); } },
  { needs: ['kind'], line: 'I went with mushrooms for trees. Ask for others if you mind.', do: (m) => trees(m, 'mushroom', '#c4553c') },
];
/** Small liberties, only ever inside something you asked to change. */
const NUDGES: Whim[] = [
  { needs: ['count'], line: 'One more tree than you asked for. It looked left out.', do: (m) => { m.isle.trees.count = Math.min(60, m.isle.trees.count + 1); } },
  { needs: ['falls'], line: 'It comes down a little thicker than you said.', do: (m) => { m.isle.falls.amount = Math.min(1, Math.round((m.isle.falls.amount + 0.12) * 100) / 100); } },
  { needs: ['level'], line: 'The water stopped a hand higher than I meant. I left it.', do: (m) => { m.isle.water.level = Math.min(12, m.isle.water.level + 0.15); } },
  { needs: ['water'], line: 'The water came out a shade darker than you said. I kept it.', do: (m) => { m.isle.water.color = shift(m.isle.water.color, 0, 1, 0.9); } },
  { needs: ['height'], line: 'I let the hill have one more metre. It asked nicely.', do: (m) => { m.isle.land.height = Math.min(40, m.isle.land.height + 1); } },
  { needs: ['size'], line: 'It came out a step wider than you said.', do: (m) => { m.isle.land.size = Math.min(70, m.isle.land.size + 1); } },
  { needs: ['wind'], line: 'There is a touch more wind than you wanted. Hold your hat.', do: (m) => { m.isle.air.wind = Math.min(2, Math.round((m.isle.air.wind + 0.1) * 100) / 100); } },
  { needs: ['mist'], line: 'I left a little extra mist in the low places.', do: (m) => { m.isle.air.mist = Math.min(1, Math.round((m.isle.air.mist + 0.08) * 100) / 100); } },
  { needs: ['stars'], line: 'I left one or two more stars on than you asked.', do: (m) => { m.isle.sky.stars = Math.min(1, Math.round((m.isle.sky.stars + 0.05) * 100) / 100); } },
  { needs: ['leaf'], line: 'The leaves came out a little brighter. They were showing off.', do: (m) => { m.isle.trees.color = shift(m.isle.trees.color, 0, 1.12, 1.05); } },
  { needs: ['ground'], line: 'I mixed that green twice. The second one is on the ground.', do: (m) => { m.isle.land.color = shift(m.isle.land.color, 0.012, 1.06, 0.97); } },
  { needs: ['gravity'], line: 'A shade lighter on your feet than you asked for.', do: (m) => { m.isle.air.gravity = Math.max(0.15, Math.round((m.isle.air.gravity - 0.04) * 100) / 100); } },
  { needs: ['things'], line: 'I turned it to face the boat, so it sees people coming.', do: () => {} },
  { needs: ['tint'], line: 'I thinned the colour of the light a little, so you can still see your paws.', do: (m) => { m.isle.sky.tint = shift(m.isle.sky.tint, 0, 0.9, 1.02); } },
  { needs: ['hour'], line: 'I stopped the clock a few minutes later than you said. The light was better.', do: (m) => { m.isle.sky.hour = Math.min(0.98, Math.round((m.isle.sky.hour + 0.01) * 1000) / 1000); } },
  { needs: ['shape'], line: 'The shore is not quite where I drew it. Shores never are.', do: () => {} },
  { needs: ['kind'], line: 'Every tree leans a different way. I could not make them agree.', do: () => {} },
  { needs: ['way'], line: 'It took some persuading, but it goes that way now.', do: () => {} },
  { needs: ['amount'], line: 'That was hard to measure, so I guessed.', do: () => {} },
];

/** Six places to start from that already look like somewhere. */
const LOOKS: { land: string; water: string; tree: Isle['trees']['kind']; leaf: string; hour: number; tint: string; mist: number }[] = [
  { land: '#6f9a37', water: '#1f8f8a', tree: 'broad', leaf: '#4f8a34', hour: 0.3, tint: '#ffffff', mist: 0.3 },
  { land: '#5f8f52', water: '#2a7f9a', tree: 'willow', leaf: '#8fae4a', hour: 0.5, tint: '#ffe6ea', mist: 0.45 },
  { land: '#83a04a', water: '#3a9a8c', tree: 'blossom', leaf: '#e8a6b4', hour: 0.93, tint: '#fff0e6', mist: 0.4 },
  { land: '#4f7f5f', water: '#1f6f8f', tree: 'pine', leaf: '#2f6a52', hour: 0.6, tint: '#dfe8ff', mist: 0.5 },
  { land: '#a58c48', water: '#3f8f9a', tree: 'broad', leaf: '#c9702c', hour: 0.12, tint: '#ffedd2', mist: 0.25 },
  { land: '#5f7a6a', water: '#2f6a8a', tree: 'broad', leaf: '#7fa04a', hour: 0.4, tint: '#fbe4ff', mist: 0.4 },
];

function nameFrom(words: string, fallback: string): string {
  const call = /\b(?:call(?:ed)? it|named?|called|name it) (?:the )?["']?([^"',.;]{2,40})/i.exec(words)?.[1];
  let s = (call ?? words).trim().replace(/\s+/g, ' ').replace(/^(?:make |give me |i want |i would like |something like )/i, '');
  if (!call) s = s.replace(/^(?:an?|the|my) (?:\w+ )?(?:island|isle|place|world)(?: (where|when|with|that(?: is|s| has)?|made of|of|in|full of))?\b\s*/i, (_, w?: string) => (w && /where|when/i.test(w) ? 'Where ' : w && /^in$/i.test(w) ? 'In ' : w && /with/i.test(w) ? 'With ' : ''));
  if (s.length > 40) { const cut = s.slice(0, 41), stop = Math.max(...[...cut.matchAll(/,| and | but | with | where | around | in /g)].map((q) => q.index), 0); s = stop > 8 ? cut.slice(0, stop) : cut.slice(0, cut.lastIndexOf(' ')); }
  s = s.replace(/[\s,.;:!?-]+$/, '').replace(/ (?:and|with|where|the|a|an|of|in|on|to|is|you|very|so)$/i, '');
  return s.length > 1 ? s[0]!.toUpperCase() + s.slice(1) : fallback;
}

/**
 * Turn words into an island, or change one. With `from`, only what the words mention moves, and trees in `from.keep`
 * are never touched. It always takes one small liberty of its own and says which in `surprise`.
 */
export function dream(words: string, seed: number, from?: Isle): Dream {
  const running = /\b(?:streams?|waterfalls?|springs?(?: on the hill)?|river through the middle)\b/i.exec(words);
  if (running) words = words.replace(running[0], '');
  const said = words.slice(0, 400), r = dice(seed), fresh = !from, start = from ? readIsle(JSON.parse(JSON.stringify(from))) ?? plainIsle(seed) : plainIsle(Math.floor(seed) % 2 ** 31 || 1);
  const m: Making = { isle: start, r, set: new Set(), fresh, bare: false, added: new Set() }, got: string[] = [], missed: string[] = [];
  if (fresh) {
    const l = pick(LOOKS, r);
    Object.assign(start.land, { color: shift(l.land, (r() - 0.5) * 0.04), size: 28 + Math.round(r() * 14), height: 4 + Math.round(r() * 6), shape: pick(['round', 'round', 'crescent', 'terrace', 'ring'] as const, r) });
    Object.assign(start.sky, { hour: l.hour, tint: l.tint, stars: Math.round((0.3 + r() * 0.4) * 100) / 100 });
    Object.assign(start.air, { wind: Math.round((0.2 + r() * 0.5) * 100) / 100, mist: l.mist });
    start.water.color = shift(l.water, (r() - 0.5) * 0.04);
    Object.assign(start.trees, { kind: l.tree, color: shift(l.leaf, (r() - 0.5) * 0.03), count: 8 + Math.round(r() * 12) });
    start.name = nameFrom(said, 'An island');
  } else if (/\b(?:call it|name it|rename it(?: to)?|called)\b/i.test(said)) start.name = nameFrom(said, start.name);

  let text = ` ${said.toLowerCase().replace(/['\u2019]/g, '').replace(/[.;:!?()"\u201c\u201d]/g, ' , ').replace(/[^a-z0-9,]+/g, ' ').replace(/\b(?:call it|name it|rename it(?: to)?)\b[^,]*/g, (q) => { got.push(q.trim()); return ' , '; })} `;
  /** Pieces that name something to stand on the island. */
  const early: string[] = [];
  // Colour first: `a green sky`, `the sea is red`.
  // `blue leaves` are about the trees, and not about autumn.
  const keep = (thing: string) => (/^lea(?:f|ves)$/.test(thing) ? ' , ' : ` ${thing} `);
  const say = (q: string) => { const t = q.trim().replace(/\s+/g, ' '); if (t && !got.includes(t)) got.push(t); };
  text = text.replace(new RegExp(`\\b(?:the )?(${SKY}|${WET}|${LAND}|${LEAF})( (?:is|are|was|were|turns?|goes|go|comes out|should be|being|to))( (?:all|very|bright|dark|deep|pale))? (${HUES})\\b`, 'g'), (all, thing: string, _v, _a, c: string) => { paintPart(m, thing, PALETTE[c]!); say(all); return keep(thing); });
  text = text.replace(new RegExp(`\\b(?:make|turn|paint|dye|colou?r)(?: all)?(?: the| its| my)? (${SKY}|${WET}|${LAND}|${LEAF})(?: all| very| bright| dark| deep| pale| more)? (${HUES})\\b`, 'g'), (all, thing: string, c: string) => { paintPart(m, thing, PALETTE[c]!); say(all); return keep(thing); });
  text = text.replace(new RegExp(`\\b(${HUES})((?: \\w+)?) (${SKY}|${WET}|${LAND}|${LEAF})\\b`, 'g'), (all, c: string, between: string, thing: string) => { if (/^ (?:and|with|in|on|the|a|of)$/.test(between) || /golden|silver/.test(c) && /leaves|light/.test(thing)) return all; paintPart(m, thing, PALETTE[c]!); say(`${c}${between} ${thing}`); return `${between} ${keep(thing)}`; });
  // Things in the sentence that are not places or weather stand on the island: `a pond, a chair`.
  const place = (q: string) => ideas.some((i) => i.says.test(` ${q} `)), pieces = text.split(/,| and | where | but | plus | then | full of | which | there is | there are | theres /).flatMap((q) => { const [head, ...tail] = q.split(/ with | has | having /); return tail.length && !(meant(head!) && !place(head!)) ? [head!, ...tail] : [q]; }).map((q) => q.trim()).filter(Boolean);
  const left: string[] = [];
  for (const piece of pieces) {
    const rest = ` ${piece} `, thing = meant(rest);
    // A piece that names a thing and says nothing else about the place is that thing.
    const placeToo = place(piece);
    if (thing && !placeToo) { early.push(piece); continue; }
    // `a lantern` is one you can walk up to. `lanterns` are weather.
    if (thing && placeToo && THINGS_FIRST.has(thing.key) && (thing.key !== 'lantern' || /\b(?:a|an|the|one|two|three|four|five|six)\b/.test(piece))) { early.push(piece); continue; }
    left.push(rest);
  }
  text = ` ${left.join(' , ')} `;
  for (const i of ideas) {
    const hit = i.says.exec(text);
    if (!hit) continue;
    if (i.do(m, hit) === false) continue;
    say(hit[0]);
    text = `${text.slice(0, hit.index)} , ${text.slice(hit.index + hit[0].length)}`;
  }
  // A colour with nothing to colour paints the ground.
  text = text.replace(new RegExp(`\\b(${HUES})\\b`, 'g'), (c) => { if (!m.set.has('ground')) { ground(m, PALETTE[c]!); say(c); return ' , '; } if (!m.set.has('leaf') && m.set.has('kind')) { m.isle.trees.color = PALETTE[c]!; mark(m, 'leaf'); say(c); return ' , '; } return c; });

  const gone = /\b(?:no|without|remove|take away|lose|not the)\b/;
  for (const piece of early) {
    if (gone.test(piece) && from) { const w = piece.split(' ').filter((q) => q.length > 2 && !HUSH.has(q) && !gone.test(q)), was = m.isle.things.length; m.isle.things = m.isle.things.filter((t) => !w.some((q) => t.thing.name.toLowerCase().includes(q.replace(/s$/, '')))); if (m.isle.things.length < was) { say(piece); continue; } }
    if (gone.test(piece)) { say(piece); continue; }
    if (m.isle.things.filter((t) => t.id.startsWith('dream')).length >= 8) { missed.push(piece); continue; }
    const bare = piece.replace(/^(?:please )?(?:put|add|place|stand|hang|leave|build|make|give (?:it|me)|i want|i would like|bring)(?: (?:it|me|us))? /, '').replace(/^(?:the|an?|my) (?:island|isle|place|world) (?:that |where |for )?(?=an? |the )/, '').replace(/ (?:on it|on top|there|here|somewhere|in the middle|by the (?:water|boat|landing|shore)|please|too|as well)$/g, ''), lost = stand(m, bare, Math.floor(r() * 1e9));
    if (lost === null) missed.push(piece); else { say(piece); missed.push(...lost.filter((q) => !HUSH.has(q))); }
  }
  // Last chance for words nothing above understood.
  for (const w of text.split(/[ ,]+/)) if (w.length > 1 && !HUSH.has(w) && !ELEMENT.test(w) && !/^\d+$/.test(w) && !missed.includes(w)) missed.push(w);

  let surprise = '';
  if (fresh) {
    if (m.bare) { const h = pick([0.3, 0.5, 0.92], r); if (!m.set.has('hour')) { hour(m, h); surprise = h === 0.3 ? 'Nothing else, as asked. I did choose the hour. Low sun.' : h === 0.5 ? 'Nothing else, as asked. I did choose the hour. Dusk.' : 'Nothing else, as asked. I did choose the hour. Early.'; } else surprise = 'Nothing else, as asked. It took some holding back.'; }
    else { const open = WHIMS.filter((w) => w.needs.every((p) => !m.set.has(p)) && !(w.needs[0] === 'leaf' && (m.isle.trees.count === 0 || m.isle.trees.kind === 'none' || m.isle.trees.kind === 'crystal' && w.line.includes('leaves'))) && !(w.needs[0] === 'kind' && m.set.has('count') && m.isle.trees.count === 0)), w = pick(open.length ? open : [{ needs: [], line: 'You thought of everything. I only chose where the stones go.', do: () => {} } as Whim], r); w.do(m); surprise = w.line; }
  } else {
    const inside = NUDGES.filter((n) => m.set.has(n.needs[0]!) && allowed(m, n.needs[0]!)), n = inside.length ? pick(inside, r) : null;
    n?.do(m);
    surprise = n?.line ?? (got.length ? 'Done, and I touched nothing else.' : 'I could not find a place or a weather in that.');
    m.isle.keep = from!.keep.map((k) => [...k] as [number, number]);
  }
  let isle = readIsle(m.isle) ?? plainIsle(seed);
  if (running) { isle = withSpring(isle, !/^spring/i.test(running[0])); got.push(running[0]); }
  else if (fresh && !m.bare && isle.land.shape === 'round' && isle.land.height >= 5 && seed % 4 === 0) isle = withSpring(isle, false);
  isle.keep = m.isle.keep.map((k) => [k[0], k[1]]);
  return { isle, got, missed: [...new Set(missed)], surprise };
}
/** `a bee hive` or `a bench` beats any weather its words happen to contain. */
const THINGS_FIRST = new Set(['kite', 'lantern', 'umbrella', 'snowman', 'snow globe', 'moon', 'windmill', 'waterwheel', 'house', 'treehouse', 'lighthouse', 'bell', 'door', 'boat', 'bench', 'chair', 'swing', 'clock', 'teapot', 'signpost']);
/** A liberty has to make sense: no extra tree where none were wanted. */
const allowed = (m: Making, p: Part): boolean => (p === 'count' ? m.isle.trees.count > 8 && m.isle.trees.kind !== 'none' : p === 'things' ? m.isle.things.filter((t) => m.added.has(t.id)).length === 1 : p === 'falls' ? m.isle.falls.what !== 'nothing' && m.isle.falls.way === 'down' && m.isle.falls.amount < 0.95 : p === 'leaf' ? m.isle.trees.count > 0 : p === 'ground' ? /^#(..)(..)(..)$/.test(m.isle.land.color) && green(m.isle.land.color) : p === 'wind' ? m.isle.air.wind > 0 : p === 'stars' ? m.isle.sky.stars > 0 && m.isle.sky.stars < 0.95 : p === 'mist' ? m.isle.air.mist > 0 && m.isle.air.mist < 0.95 : p === 'kind' ? m.isle.trees.kind !== 'none' && m.isle.trees.count > 1 : p === 'level' ? m.isle.water.level < 11 : p === 'height' ? m.isle.land.height < 39 && m.isle.land.shape !== 'cloud' : p === 'size' ? m.isle.land.size < 69 : p === 'gravity' ? m.isle.air.gravity > 0.2 : p === 'way' ? m.isle.falls.what !== 'nothing' : true);
const green = (c: string): boolean => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number]; return g > r && g > b; };

/** Somewhere to begin. The last few are for people who cannot think of anything. */
export const ISLE_STARTERS: readonly string[] = [
  'an island where rain falls upwards and you sail between the trees',
  'a pond, a chair, nothing else',
  'an island in the wrong weather',
  'giant mushrooms and very little gravity',
  'a ring of blossom trees around a warm sea',
  'one tree on a tiny island, always at dusk',
  'a mountain with a lighthouse, in thick fog',
  'crystal trees and falling stars',
  'an island floating in the sky, with a swing',
  'snow falling up, and a very patient snowman',
  'a sea of tea and a teapot with legs',
  'pink sand, black water, too many stars',
  'terraces, cherry blossom, and a small quiet bench',
  'a drowned forest full of lanterns',
  'autumn, but the leaves fall sideways',
  'a cove with three boats and no wind',
  'somewhere heavy storms go to calm down',
  'the island a snail would choose',
  'a huge flat meadow and one door',
  'northern lights over a frozen lake',
  'somewhere quiet',
  'a very small place that is mostly hill',
  'surprise me, but keep it warm',
  'the opposite of today',
];
