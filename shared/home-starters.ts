import type { Cell, HomeStep, Piece, Placement } from './home.ts';

export const LODGES = ['Bramble lodge', 'Long lodge', 'Two nests'] as const;
export type Lodge = 0 | 1 | 2;
export const roofPatch = (style: Lodge): Placement => ({
  id: 'roof-patch', piece: 'stick-dome', at: style === 1 ? [0, 4, 4] : [2, 4, 2], turn: 0,
});

/** The part in your paw is left out, so the last step still belongs to you. */
export function starter(style: Lodge): HomeStep[] {
  const steps: HomeStep[] = [];
  const add = (piece: Piece, at: Cell, turn = 0, paint?: number) =>
    steps.push({ do: 'place', part: { id: 'lodge-' + steps.length, piece, at, turn, paint } });
  const xs = style === 1 ? [0] : style === 2 ? [-6, -2, 2, 6] : [-2, 2];
  const zs = style === 1 ? [-4, 0, 4] : [-2, 2];
  const high = zs.at(-1)! + 2, low = zs[0]! - 2;
  const left = xs[0]! - 2, right = xs.at(-1)! + 2;
  for (const z of zs) for (const x of xs) add('footing', [x, 0, z]);
  for (const x of xs) {
    add(x === xs[0] ? 'round-door' : 'amber-window', [x, 0, high]);
    add(x === xs.at(-1) ? 'amber-window' : 'log-wall', [x, 0, low], 12);
  }
  for (const z of zs) {
    add(z === zs[0] ? 'amber-window' : 'log-wall', [left, 0, z], 18);
    add(z === zs.at(-1) ? 'amber-window' : 'log-wall', [right, 0, z], 6);
  }
  for (const [x, z, turn] of [[left, high, 18], [right, high, 0], [right, low, 6], [left, low, 12]] as const) add('round-corner', [x, 0, z], turn);
  add('hearth', [xs.at(-1)!, 0, zs[0]!]);
  add('stump', [xs[0]!, 0, 0]);
  add('lantern', [xs[0]!, 0, high + 1]);
  for (const z of zs) for (const x of xs) {
    const at = roofPatch(style).at;
    if (x !== at[0] || z !== at[2]) add('stick-dome', [x, 4, z]);
  }
  add('chimney', [xs.at(-1)!, 7, zs[0]!]);
  return steps;
}
export function sketchLodge(words: string): Lodge {
  if (/two|pair|wide|family|double|big/i.test(words)) return 2;
  if (/long|thin|bank|stream|narrow/i.test(words)) return 1;
  return 0;
}
