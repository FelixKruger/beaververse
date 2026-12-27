// Every word about getting about in the far valley: buttons, short lines, and what each place is called in a sentence. Plain, short and true, like lines.ts.
import type { Spot } from '../../shared/where.ts';

export const VALLEY_WORDS = {
  /** The round buttons say what a press does now. */
  slide: 'Slide', brake: 'Brake', open: 'Open the leaf', letGo: 'Let go',
  /** Said once each, the first time. */
  firstSlide: (touch: boolean) => (touch ? 'Lean with the stick. The tail is your brake, the arrow is a hop.' : 'Lean with A and D. F is your brake, Space is a hop.'),
  firstLeaf: (touch: boolean) => (touch ? 'Lean to steer. Tap the arrow again to let go.' : 'Lean to steer. Press Space again to let go.'),
  firstWind: 'The wind goes up here. Stay in it.',
  noWings: 'No wings in town, says Bramble. Outside is fine.',
  cloud: 'You fell off the end of the world. It happens. This cloud is going back up.',
  lifted: 'That was a tight spot. Up you go.',
  sling: (to: string) => `A bent tree with a nest on a rope. Sit in it, and it throws you ${to}.`, sit: 'Sit in it', later: 'Not now',
  /** Where each sling throws you, to follow "it throws you". */
  to: {
    'to-crossroads': 'to the crossroads', 'to-town': 'all the way back to town, into the pond', 'to-sogwood': 'to Sogwood', 'to-redleaf': 'to Redleaf', 'to-olddam': 'to the Old Dam', 'from-sogwood': 'back to the crossroads',
    'from-redleaf': 'back to the crossroads', 'from-olddam': 'back to the crossroads', 'to-whitetooth': 'to the foot of Whitetooth', 'to-windysteps': 'to the Windy Steps', 'to-drop': 'to the Drop', 'from-drop': 'back to the Old Dam',
  } as Record<string, string>,
  come: 'Come to me', comeText: (where: string) => `Come to me ${where} in Nearly.`, comeCopied: 'Link copied. Whoever opens it lands beside you. It works for one day.', comeShared: 'Whoever opens that link lands beside you. It works for one day.',
  comeOffline: 'That works once the town is online.',
  called: (name: string, where: string, here: boolean) => (here ? `${name} is ${where}. You will land beside them.` : `${name} was ${where}. You will land there.`),
  growing: 'The valley is still growing. One moment.', gone: (name: string) => `${name} has gone, but this is where they stood.`,
};

/** Where somebody is, to follow "is". Places first, then the parts of the valley. */
export const SPOT_WORDS: Record<Spot, string> = {
  pond: 'at the pond', town: 'in town', dam: 'on the dam',
  longgrass: 'in Longgrass', sogwood: 'in Sogwood', redleaf: 'in Redleaf', olddam: 'at the Old Dam', whitetooth: 'on Whitetooth', windysteps: 'on the Windy Steps', drop: 'at the Drop',
  'south-gate': 'at the south gate', crossroads: 'at the crossroads', 'crossroads-bridge': 'at the crossroads bridge', 'scarecrow-field': 'in the scarecrow field', footprints: 'by the footprints',
  'moose-bridge': 'on the narrow boardwalk', toadstools: 'under the tall toadstools', 'flat-frog': 'with the singing frog', 'boat-tree': 'under the boat in the tree', 'still-pool': 'at the still pool',
  'upside-down': 'at the upside-down house', 'hill-jetty': 'at the jetty on the hill', 'great-maple': 'at the great maple', 'badger-ladder': 'by the painter\u2019s ladder',
  'dam-west': 'at the west end of the Old Dam', 'dam-gap': 'at the hole in the Old Dam', 'dam-east': 'at the east end of the Old Dam', 'wet-clay': 'on the wet clay', 'old-bath': 'at the bathtub',
  sofa: 'by the sofa', 'snore-cave': 'at the snoring cave', 'ice-pond': 'at the frozen pond', peak: 'at the top of Whitetooth',
  'fish-bowl': 'with the fish in the bowl', 'hat-wind': 'on the highest step', 'echo-step': 'at the echo', 'last-stump': 'at the last stump', 'drop-bench': 'at the end of the road',
};
export const spotWords = (spot: Spot): string => SPOT_WORDS[spot] ?? 'in the valley';
