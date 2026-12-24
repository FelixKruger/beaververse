// Named places, building plots and slings in the far valley. Quests, the map, agents and builders all use these ids.
import type { ZoneId } from './wilds.ts';

/** The old water line. Long ago one lake filled the valley to this height, and everything old still shows it. */
export const OLD_SHORE = 15.5;

export interface FarPlace { id: string; zone: ZoneId | 'town'; x: number; z: number; /** How close counts as being there. */ r: number; name: string; what: string }
/** Heights are never written here: a place stands on whatever `groundHeight` or a deck gives it. */
export const FAR_PLACES: readonly FarPlace[] = [
  { id: 'south-gate', zone: 'town', x: -2, z: 58, r: 7, name: 'The south gate', what: 'The road out of town starts here.' },
  { id: 'crossroads', zone: 'longgrass', x: -8, z: 206, r: 12, name: 'The crossroads', what: 'Every road and every sling in the valley meets here.' },
  { id: 'crossroads-bridge', zone: 'longgrass', x: 12, z: 194, r: 7, name: 'The crossroads bridge', what: 'It goes over the river. There is a door in the third plank.' },
  { id: 'scarecrow-field', zone: 'longgrass', x: 46, z: 146, r: 10, name: 'The scarecrow field', what: 'Crows, and a post with nobody on it.' },
  { id: 'footprints', zone: 'longgrass', x: -58, z: 160, r: 8, name: 'The footprints', what: 'They start in the middle of the meadow.' },
  { id: 'shell-bank', zone: 'longgrass', x: 40, z: 206, r: 7, name: 'The shell bank', what: 'River mussels, a long way above the river.' },
  { id: 'moose-bridge', zone: 'sogwood', x: -112, z: 206, r: 7, name: 'The narrow boardwalk', what: 'Wide enough for one beaver or half a moose.' },
  { id: 'toadstools', zone: 'sogwood', x: -214, z: 206, r: 16, name: 'The tall toadstools', what: 'Mushrooms as high as houses. They bounce.' },
  { id: 'flat-frog', zone: 'sogwood', x: -164, z: 236, r: 7, name: 'The singing frog', what: 'He has one note and he is proud of it.' },
  { id: 'boat-tree', zone: 'sogwood', x: -246, z: 262, r: 9, name: 'The boat in the tree', what: 'A rowing boat, fifteen metres up.' },
  { id: 'still-pool', zone: 'sogwood', x: -184, z: 282, r: 8, name: 'The still pool', what: 'A place to sit and look at lights.' },
  { id: 'upside-down', zone: 'redleaf', x: 150, z: 186, r: 9, name: 'The upside-down house', what: 'The front door is on the roof.' },
  { id: 'hill-jetty', zone: 'redleaf', x: 176, z: 248, r: 8, name: 'The jetty on the hill', what: 'A jetty in a wood, with no water anywhere near.' },
  { id: 'great-maple', zone: 'redleaf', x: 236, z: 244, r: 12, name: 'The great maple', what: 'The biggest red tree in the valley. You can climb it.' },
  { id: 'badger-ladder', zone: 'redleaf', x: 214, z: 150, r: 7, name: 'The painter\'s ladder', what: 'Somebody is putting the leaves back up.' },
  { id: 'dam-west', zone: 'olddam', x: -84, z: 396, r: 9, name: 'The Old Dam, west end', what: 'You can walk on top from here.' },
  { id: 'dam-gap', zone: 'olddam', x: 22, z: 431, r: 14, name: 'The hole in the Old Dam', what: 'The lake went out through this.' },
  { id: 'dam-east', zone: 'olddam', x: 76, z: 396, r: 9, name: 'The Old Dam, east end', what: 'The road to the Windy Steps starts here.' },
  { id: 'wet-clay', zone: 'olddam', x: -26, z: 372, r: 8, name: 'The wet clay', what: 'The bottom of a lake that is not there any more.' },
  { id: 'old-bath', zone: 'olddam', x: 44, z: 470, r: 7, name: 'The bathtub', what: 'Its owner has been waiting for water for a long time.' },
  { id: 'sofa', zone: 'whitetooth', x: -128, z: 424, r: 6, name: 'The sofa', what: 'It wants to see the view from the top.' },
  { id: 'snore-cave', zone: 'whitetooth', x: -262, z: 540, r: 8, name: 'The snoring cave', what: 'Something in here snores hard enough to push you out.' },
  { id: 'ice-pond', zone: 'whitetooth', x: -128, z: 520, r: 11, name: 'The frozen pond', what: 'There is a fish under the ice.' },
  { id: 'peak', zone: 'whitetooth', x: -217, z: 505, r: 7, name: 'The top of Whitetooth', what: 'You can see the whole valley from here.' },
  { id: 'giant-carving', zone: 'whitetooth', x: -226, z: 494, r: 5, name: 'The carving', what: 'A very big animal, eating water weed.' },
  { id: 'fish-bowl', zone: 'windysteps', x: 158, z: 462, r: 6, name: 'The fish in the bowl', what: 'She would like to see the stars.' },
  { id: 'hat-wind', zone: 'windysteps', x: 246, z: 552, r: 13, name: 'The highest step', what: 'The wind up here keeps hats.' },
  { id: 'echo-step', zone: 'windysteps', x: 286, z: 448, r: 10, name: 'The echo', what: 'It has started adding a beat of its own.' },
  { id: 'last-stump', zone: 'drop', x: -16, z: 640, r: 5, name: 'The last stump', what: 'Behind it the river goes over nothing.' },
  { id: 'drop-bench', zone: 'drop', x: -36, z: 638, r: 6, name: 'The end of the road', what: 'A bench, and a lot of sky.' },
];
export const farPlace = (id: string): FarPlace => { const p = FAR_PLACES.find((q) => q.id === id); if (!p) throw new Error(`No place called ${id}.`); return p; };

/** Land for homes: four greens with six plots round each. Every row of the valley has the same 24; when they are full, the next beaver opens a new row. */
export const PLOT_SIZE = { wide: 16, tall: 12 } as const;
export interface Lot { id: string; x: number; z: number; /** The front of the plot looks this way: 0 is south. */ yaw: number; green: number }
export const GREENS: readonly (readonly [x: number, z: number])[] = [[-90, 118], [80, 112], [-76, 232], [84, 266]];
export const LOTS: readonly Lot[] = GREENS.flatMap(([gx, gz], green) => Array.from({ length: 6 }, (_, i) => {
  // The ring is open on the side of the road, so everybody comes in the same way.
  const door = gx < 0 ? Math.PI / 2 : -Math.PI / 2, a = door + Math.PI * (0.29 + i * 0.284), x = gx + Math.sin(a) * 29, z = gz + Math.cos(a) * 29;
  return { id: `g${green + 1}-${i + 1}`, x, z, yaw: Math.atan2(gx - x, gz - z), green };
}));

/** Bent trees that throw you across the valley. One at the crossroads for every part of it, and one in each part to come back. */
export interface Sling { id: string; from: readonly [x: number, z: number]; to: readonly [x: number, z: number]; label: string }
export const SLINGS: readonly Sling[] = [
  { id: 'to-crossroads', from: [10, 45], to: [-23, 201], label: 'To the crossroads' },
  { id: 'to-town', from: [-15, 200], to: [0, 2], label: 'To town, into the pond' },
  { id: 'to-sogwood', from: [-22, 212], to: [-200, 209], label: 'To Sogwood' },
  { id: 'to-redleaf', from: [8, 216], to: [212, 168], label: 'To Redleaf' },
  { id: 'to-olddam', from: [-17, 221], to: [-95, 395], label: 'To the Old Dam' },
  { id: 'from-sogwood', from: [-205, 243], to: [-14, 213], label: 'Back to the crossroads' },
  { id: 'from-redleaf', from: [207, 177], to: [-1, 215], label: 'Back to the crossroads' },
  { id: 'from-olddam', from: [-102, 389], to: [-6, 225], label: 'Back to the crossroads' },
  { id: 'to-whitetooth', from: [-106, 396], to: [-126, 486], label: 'To Whitetooth' },
  { id: 'to-windysteps', from: [95, 392], to: [182, 493], label: 'To the Windy Steps' },
  { id: 'to-drop', from: [-64, 413], to: [-51, 615], label: 'To the Drop' },
  { id: 'from-drop', from: [-64, 618], to: [-114, 398], label: 'Back to the Old Dam' },
];
