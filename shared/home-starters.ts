import type { Cell, HomeStep, Piece, Placement } from './home.ts';

export const LODGES = ['Bramble lodge', 'Long lodge', 'Two nests', 'Bell tower', 'Burrow', 'Upturned boat',
  'Stump lookout', 'Crooked stack', 'Water mill', 'Orchard hall'] as const;
export type Lodge = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export const STARTERS = 6;

/** Plans use ordinary shelf pieces. Each roof is a rectangle of tiles until a builder takes a bite out. */
function plan(style: Lodge) {
  const steps: HomeStep[] = [];
  let patch: Placement;
  function add(piece: Piece, x: number, y: number, z: number, turn = 0, paint?: number) {
    const at: Cell = [x, y, z];
    steps.push({ do: 'place', part: { id: 'lodge-' + steps.length, piece, at, turn, paint } });
  }
  function room(xs: number[], zs: number[], y: number, wall: Piece, roof?: Piece, door = 0, hole = false) {
    const left = xs[0] - 2, right = xs.at(-1)! + 2, back = zs[0] - 2, front = zs.at(-1)! + 2;
    if (!y || style === 1 || style === 2) for (const z of zs) for (const x of xs) add(y ? 'deck' : 'footing', x, y, z);
    for (const x of xs) {
      add(x === door ? 'round-door' : wall === 'bark-wall' && x !== xs[0] ? wall : 'amber-window', x, y, front);
      if (style === 9 && back === 2) continue;
      add(x === xs[0] ? 'amber-window' : wall, x, y, back, 12);
    }
    for (const z of zs) {
      add(z === zs[0] ? 'amber-window' : wall, left, y, z, 18);
      add(z === zs.at(-1) ? 'amber-window' : wall, right, y, z, 6);
    }
    if (style !== 3 || y !== 8) for (const [x, z, turn] of [[left, front, 18], [right, front, 0], [right, back, 6], [left, back, 12]]) add('round-corner', x, y, z, turn);
    if (!roof) return;
    for (const z of zs) for (const x of xs) {
      if (hole && x === xs.at(-1) && z === zs.at(-1)) patch = { id: 'roof-patch', piece: roof, at: [x, y + 4, z], turn: 0 };
      else add(roof, x, y + 4, z);
    }
    add('chimney', xs[0], Math.min(18, y + 7), zs[0]);
  }
  const pair = [-2, 2], three = [-4, 0, 4];
  switch (style) {
    case 0:
      room(three, three, 0, 'log-wall', 'stick-dome', 0, true);
      add('planter', -4, 0, 7); add('branch-store', 8, 0, 3);
      break;
    case 1:
      for (const x of [-10, -6, -2, 2, 6, 10]) for (const z of [-1, 3, 7]) add('pool', x, 0, z);
      room([-6, -2, 2, 6], [-3, 1], 4, 'woven-wall', 'shingle', -2, true);
      add('steps', -2, 0, 5); add('deck', 2, 4, 5); add('rope', 2, 4, 7);
      break;
    case 2:
      room([-10, -6], pair, 0, 'log-wall', 'turf', -6);
      room([6, 10], pair, 4, 'woven-wall', 'stick-dome', 6, true);
      add('steps', 6, 0, 6);
      for (const x of [-2, 2]) add('bridge', x, 4, 1);
      break;
    case 3:
      for (const y of [0, 4, 8]) room(pair, pair, y, y ? 'woven-wall' : 'stone-wall', undefined, y ? 99 : -2);
      room(pair, pair, 12, 'log-wall', 'shingle', 99, true);
      add('awning', -2, 4, 4); add('rope', 2, 4, 4);
      break;
    case 4:
      room(three, pair, 0, 'stone-wall', 'turf', 0, true);
      for (const side of [-1, 1]) for (const z of [-4, 0, 4]) add('bank', side * 7, 0, z, side * 6 + 12);
      for (const x of three) add('bank', x, 0, -5);
      add('planter', 3, 0, 6);
      break;
    case 5:
      room([-6, -2, 2, 6], pair, 0, 'woven-wall', 'boat-roof', 2, true);
      add('rope', -5, 0, 6); add('branch-store', 10, 0, 0);
      break;
    case 6:
      room(pair, pair, 0, 'bark-wall', undefined, -2);
      room(pair, pair, 4, 'bark-wall', 'turf', 99, true);
      add('lookout', 2, 11, -2); add('lookout', -2, 11, -2);
      for (const s of [-1, 1]) add('bank', s * 5, 0, -2, 12 + s * 6);
      break;
    case 7:
      room([-4, 0], pair, 0, 'stone-wall', undefined, 0);
      room(pair, [0, 4], 4, 'log-wall', undefined, 99);
      room([0, 4], pair, 8, 'woven-wall', 'stick-dome', 99, true);
      add('post', 6, 0, 4); add('post', 6, 4, 4);
      break;
    case 8:
      room([-6, -2], three, 0, 'stone-wall', 'shingle', -2, true);
      for (const x of [3, 7, 11]) for (const z of [-6, -2, 2, 6]) add('pool', x, 0, z);
      add('dam-log', 7, 0, -6); add('gate', 3, 0, -6); add('flume', 3, 0, -2);
      add('spout', 3, 0, 2); add('wheel', 3, 0, 5);
      break;
    case 9:
      room([-6, -2, 2, 6], [-4, 0], 0, 'log-wall', 'shingle', 99);
      room(pair, [4, 8], 0, 'woven-wall', 'stick-dome', -2, true);
      for (const x of [-8, 8]) for (const z of [4, 8]) add('planter', x, 0, z);
      break;
  }
  const y = style === 1 ? 4 : 0;
  add('hearth', style === 2 ? -10 : style === 8 ? -6 : -2, y, -2);
  add('stump', style === 2 ? -6 : style === 8 ? -2 : 0, y, 0);
  add('lantern', -3, 0, 10);
  steps.sort((a, b) => (a.do === 'place' ? a.part.at[1] : 0) - (b.do === 'place' ? b.part.at[1] : 0));
  return { steps, patch: patch! };
}
export function roofPatch(style: Lodge): Placement { return plan(style).patch; }
export function starter(style: Lodge): HomeStep[] { return plan(style).steps; }

export function sketchLodge(words: string): Lodge {
  if (/mill|wheel|flume|gate/i.test(words)) return 8;
  if (/stump|tree|lookout/i.test(words)) return 6;
  if (/stack|crooked|lean/i.test(words)) return 7;
  if (/orchard|hall|garden/i.test(words)) return 9;
  if (/tower|tall|high/i.test(words)) return 3;
  if (/boat|hull|ship/i.test(words)) return 5;
  if (/burrow|grass|earth|hill/i.test(words)) return 4;
  if (/two|pair|wide|family|double|big/i.test(words)) return 2;
  if (/long|thin|bank|stream|narrow|stilt/i.test(words)) return 1;
  return 0;
}
