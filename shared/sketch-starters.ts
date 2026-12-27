// What the grey words offer before anybody has typed. Apart from the sketchbook itself, because these are wanted first.
import type { ThingKind } from './thing.ts';

export type Lean = 'carving' | 'sound' | 'water' | 'how' | 'far' | 'company';
export interface Starter { words: string; kind: ThingKind; lean: Lean }
const set = (lean: Lean, kind: ThingKind, words: string): Starter[] => words.split('|').map((w) => ({ words: w, kind, lean }));
export const STARTERS: Starter[] = [
  ...set('carving', 'thing', 'a chair with only one leg|a crooked tower of cups|a chewed rocking horse|a throne for a mouse|a half finished boat|an old mossy stone frog|a wooden bear with a fish'),
  ...set('sound', 'thing', 'a drum that wakes a duck|a bell that hums at night|an octopus playing the piano|a fox with an accordion|a snail that plays one low note|five bottles that whistle in the wind|a very proud rooster'),
  ...set('water', 'thing', 'a whale that spits when someone slaps|an elephant in a bath|a frog in a teacup|a fish with legs|a snail under an umbrella|a teapot that rains a little|a sad cloud'),
  ...set('how', 'thing', 'a teapot with legs|a machine that spins a brass cog|a clock with wings|a lamp shaped like a mushroom|a chest that opens when you come near|a windmill on wheels|a snail with a propeller'),
  ...set('far', 'thing', 'an owl lighthouse|a house on a snail|a hot air balloon with a flag|a tall crooked house|a tower of snails|a rocket made of cheese|a moon that glows when somebody slaps'),
  ...set('company', 'thing', 'a bench for two|a bear hugging a lantern|two ducks under an umbrella|a chair with a cat asleep on it|a very shy monster|a hedgehog holding a balloon|a small ghost with a candle|a grumpy teapot'),
  ...set('carving', 'hat', 'a hat with antlers|a crown of acorns|a stack of books'),
  ...set('sound', 'hat', 'a hat with a bell|a sleepy gramophone|a robin that sings when a ring comes in'),
  ...set('water', 'hat', 'a duck in a nest|a boat with a red sail|a surprised fish'),
  ...set('how', 'hat', 'a propeller hat|a windmill|a cuckoo clock'),
  ...set('far', 'hat', 'a lighthouse that glows at night|a wizard hat with a bird on it'),
  ...set('company', 'hat', 'a sleepy cat|a birthday cake|a small house with a chimney'),
];
