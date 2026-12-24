import { Kit } from '../engine/kit.ts';
import type { Look } from '../engine/kit.ts';
import type { Piece } from '../../shared/home.ts';

const oak: Look = { color: '#9d633a', kind: 'wood', vary: .15 };
const bark: Look = { color: '#745033', kind: 'bark', vary: .16 };
const cut: Look = { color: '#c99a63', kind: 'wood', vary: .12 };
const clay: Look = { color: '#9c573b', kind: 'stone', moss: .1, vary: .12 };
const stone: Look = { color: '#8f8b74', kind: 'stone', moss: .35, vary: .2 };
const leaf: Look = { color: '#657b45', kind: 'leaf', vary: .16 };
const amber: Look = { color: '#ffad45', kind: 'glow', glow: 1.55, phase: 0 };
const dark: Look = { color: '#493321', kind: 'wood' };
const rope: Look = { color: '#b18c58', kind: 'cloth' };

function frame(k: Kit, window: boolean): void {
  const r = window ? .46 : .68, cy = window ? 1.15 : .72;
  for (let i = 0; i < 7; i++) {
    const y = .16 + i * .28;
    const end = Math.abs(y - cy) < r ? Math.sqrt(r * r - (y - cy) ** 2) : (!window && y < cy ? r * .84 : 0);
    k.log([-1.05, y, -.01], [-end, y + k.r(-.013, .013), -.01], .145, .135, bark, 6);
    if (end > 0) k.log([end, y, -.01], [1.08, y + k.r(-.012, .012), -.01], .137, .148, bark, 6);
  }
  const points = Array.from({ length: 15 }, (_, i) => {
    const a = Math.PI * 2 * i / 14;
    return [Math.sin(a) * r * 1.04, Math.max(window ? .52 : .07, cy + Math.cos(a) * r), .147] as [number, number, number];
  });
  k.tube(points, window ? .093 : .123, cut, 6);
  if (window) {
    k.rock(0, cy, .08, .45, .45, .075, amber, 8);
    k.board(0, cy, .2, .065, .92, .097, dark);
    k.board(0, cy, .2, .88, .065, .097, dark);
    k.board(0, .64, .17, 1.13, .11, .29, cut);
  } else {
    k.board(0, .055, .14, 1.55, .11, .54, cut);
    for (const x of [-.75, .76]) k.beam([x, .08, .18], [x * .82, .75, .14], .18, .19, oak);
  }
}

export function pieceShape(piece: Piece | 'path' | 'stake' | 'hedge' | 'far' | 'lawn' | 'carrier' | 'leg', seed: number) {
  const k = new Kit(seed);
  switch (piece) {
    case 'lawn':
      k.block(0, -.12, 0, 8.45, .25, 8.55, { color: '#788349', kind: 'stone', moss: .5 }, .16, .24);
      break;
    case 'carrier':
      k.rock(0, .27, 0, .12, .11, .12, amber, 7);
      k.log([-.38, .08, 0], [.38, .09, 0], .09, .062, cut, 6);
      break;
    case 'leg': k.log([0, -1, 0], [.018, 0, .016], .125, .092, bark, 6); break;
    case 'footing':
      k.block(0, .028, 0, 2.05, .11, 2.05, stone, .07);
      for (let i = 0; i < 6; i++) k.rock(k.r(-.9, .9), .01, k.r(-.92, .92), .26, .19, .22, stone, 5);
      break;
    case 'deck':
    case 'lookout':
      for (let i = 0; i < 6; i++) k.board(-.83 + i * .33, .026, 0, .32, .17, 2.05 + k.r(-.04, .08), oak);
      if (piece === 'lookout') for (const x of [-.81, .84]) for (const z of [-.79, .79]) k.log([x, -1, z], [x, .85, z], .108, .089, bark, 6);
      if (piece === 'lookout') k.beam([-.82, .75, -.79], [.86, .76, -.79], .13, .14, oak);
      break;
    case 'log-wall':
      for (let i = 0; i < 7; i++) {
        const y = .14 + i * .286, end = i % 2 ? .95 : 1.14;
        k.log([-end, y, k.r(-.025, .02)], [end, y + k.r(-.04, .04), k.r(-.025, .035)], .154, .133, bark, 7);
        if (i % 3 === 0) k.rock(k.r(-.7, .7), y, .12, .12, .074, .033, oak, 5);
      }
      break;
    case 'round-corner':
      for (let i = 0; i < 7; i++) {
        const y = .14 + i * .286;
        k.log([-.39, y, -.085], [.23, y + .015, .035], .138, .127, i % 2 ? oak : bark, 6);
        k.log([-.105, y, -.42], [.06, y - .028, .25], .146, .13, i % 2 ? bark : oak, 6);
      }
      k.log([.16, -.02, .16], [.095, 2.13, .042], .184, .11, bark, 8);
      break;
    case 'round-door': frame(k, false); break;
    case 'amber-window': frame(k, true); break;
    case 'stick-dome':
    case 'far': {
      k.turned([[1.15, 0], [1.24, .16], [1.13, .48], [.83, .89], [.47, 1.12], [.12, 1.26], [0, 1.27]], bark, 14);
      for (let i = 0; i < 22; i++) {
        const a = i * 2.39996, x = Math.cos(a), z = Math.sin(a), h = k.r(.66, 1.16);
        k.log([x * k.r(1.07, 1.28), k.r(.21, .46), z * k.r(1.07, 1.28)], [x * k.r(.18, .45) - z * .35, h + .25, z * k.r(.18, .54) + x * .35], k.r(.037, .071), .024, i % 3 ? oak : cut, 5);
      }
      for (let i = 0; i < 5; i++) {
        const a = i * 2.4;
        k.rock(Math.cos(a) * .59, .82 + i * .036, Math.sin(a) * .6, .28, .08, .24, leaf, 5);
      }
      if (piece === 'far') {
        k.block(0, -.38, 0, 1.92, .84, 1.86, oak, .14);
        k.rock(.32, -.25, .94, .25, .21, .025, amber, 7);
      }
      break;
    }
    case 'chimney':
      for (let i = 0; i < 4; i++) k.block(i * .043, .1 + i * .215, 0, .46 - i * .02, .24, .49, i % 2 ? stone : clay, .048);
      k.block(.14, .93, 0, .53, .12, .56, stone);
      k.rock(.14, .99, 0, .155, .012, .145, dark, 8);
      break;
    case 'hearth':
      for (let i = 0; i < 9; i++) k.rock(Math.sin(i * .698) * .59, .12, Math.cos(i * .698) * .59, .26, .19, .24, stone, 5);
      k.log([-.36, .14, -.08], [.35, .19, .11], .09, .064, oak, 5);
      k.rock(0, .27, 0, .3, .2, .24, amber, 6);
      break;
    case 'stump':
      k.log([0, .02, 0], [.02, .55, .03], .45, .37, bark, 9);
      k.turned([[.385, .54], [.365, .58], [0, .58]], cut, 12);
      break;
    case 'lantern': k.lantern(0, .41, 0, 1.22, 0, '#ffac4d', 4); break;
    case 'rope':
      k.tube([[-.99, .54, 0], [-.5, .23, 0], [0, .12, 0], [.5, .24, 0], [.99, .54, 0]], .039, rope, 5);
      for (const x of [-.96, .96]) k.log([x, 0, 0], [x, .63, 0], .057, .046, bark, 5);
      for (let i = -1; i <= 1; i++) k.board(i * .42, .105 + i * i * .07, .025, .24, .2, .026, i ? clay : leaf);
      break;
    case 'shingle':
      for (const side of [-1, 1]) for (let i = 0; i < 4; i++) k.at(side * (.14 + i * .29), 1.02 - i * .225, 0, 0, () => {
        for (let j = 0; j < 4; j++) k.board(0, 0, -.78 + j * .52, .44, .088, .53, clay);
      }, 0, side * -.65);
      break;
    case 'turf':
      k.rock(0, .09, 0, 1.38, .66, 1.34, leaf, 10);
      for (let i = 0; i < 8; i++) k.rock(k.r(-.75, .75), .58, k.r(-.66, .66), .09, .085, .09, i % 2 ? cut : clay, 4);
      break;
    case 'steps':
      for (let i = 0; i < 6; i++) k.board(0, .11 + i * .22, .84 - i * .33, 1.65, .23, .43, oak);
      break;
    case 'post': k.log([0, -1.5, 0], [.045, 2.03, -.025], .15, .11, bark, 8); break;
    case 'low-rail':
      for (const x of [-.78, .8]) k.log([x, -.02, 0], [x, .75, 0], .09, .07, bark, 6);
      k.log([-.99, .63, 0], [.99, .68, 0], .073, .085, oak, 6);
      break;
    case 'woven-wall':
      for (let i = -4; i <= 4; i++) k.log([i * .24, .02, 0], [i * .24 + .04, 1.98, .018], .057, .034, bark, 5);
      for (let i = 0; i < 10; i++) {
        const y = .16 + i * .18;
        k.tube(Array.from({ length: 9 }, (_, j) => [(j - 4) * .25, y + j * .005, (i + j) % 2 ? .075 : -.075]), .052, i > 6 ? cut : oak, 5);
      }
      break;
    case 'stone-wall':
      for (let i = 0; i < 5; i++) for (let x = -1; x <= 1; x++) k.rock(x * .64 + (i % 2 ? .067 : -.035), .19 + i * .39, 0, .38, .247, .24, stone, 6);
      break;
    case 'bed':
      k.rock(0, .19, 0, .75, .255, 1.01, cut, 9);
      k.rock(0, .34, .07, .64, .19, .82, { color: '#95737b', kind: 'cloth' }, 9);
      k.rock(0, .47, -.5, .47, .165, .27, { color: '#e4cb9f', kind: 'cloth' }, 8);
      break;
    case 'planter':
      k.turned([[.43, 0], [.59, .48], [.52, .51], [.49, .38], [0, .38]], clay, 12);
      for (let i = 0; i < 7; i++) {
        const x = k.r(-.35, .35), z = k.r(-.36, .36), y = k.r(.65, .98);
        k.log([x, .38, z], [x * 1.1, y, z * 1.16], .02, .008, leaf, 5);
        k.rock(x * 1.1, y, z * 1.16, .085, .072, .087, i % 2 ? clay : cut, 5);
      }
      break;
    case 'sign':
    case 'stake':
      k.log([0, -.1, 0], [.05, 1.26, .025], .078, .055, oak, 6);
      k.board(.01, 1.01, .071, piece === 'sign' ? .92 : .53, .37, .093, cut);
      break;
    case 'awning':
      for (let i = -2; i <= 2; i++) k.beam([i * .36, .99, -.33], [i * .36, .68 + Math.abs(i) * .045, .85], .4, .074, leaf);
      for (const x of [-.74,.74]) k.beam([x, .33, -.31], [x, .72, .56], .09, .08, oak);
      break;
    case 'branch-store':
      for (let i = 0; i < 12; i++) k.log([k.r(-.8, -.51), .13 + Math.floor(i / 4) * .18, (-1.5 + i % 4) * .23], [k.r(.55, .81), .15 + Math.floor(i / 4) * .18, (-1.5 + i % 4) * .23], .12, .11, bark, 6);
      break;
    case 'plunge-hole':
      k.turned([[.98, .03], [.96, .22], [.69, .24], [.63, .02]], oak, 16);
      k.turned([[.67, .045], [0, .045]], { color: '#3a7379', kind: 'wet' }, 16);
      break;
    case 'dam-log':
      for (let i = 0; i < 4; i++) k.log([-1.04, .15 + .25 * i, .18 - i * .086], [1.03, .15 + .25 * i, .05 - i * .086], .17, .14, bark, 7);
      break;
    case 'gate':
      for (const x of [-.73, .73]) k.log([x, 0, 0], [x, 1.24, 0], .11, .09, oak, 7);
      for (let i = -2; i <= 2; i++) k.board(i * .239, .48, .04, .229, .92, .14, cut);
      k.beam([-.76, 1.09, 0], [.77, 1.09, 0], .13, .19, oak);
      break;
    case 'flume':
    case 'spout':
      k.beam([0, .63, -.99], [0, .38, 1], .66, .12, oak);
      for (const x of [-.33, .33]) k.beam([x, .75, -.99], [x, .52, 1], .1, .23, cut);
      if (piece === 'spout') k.tube([[0, .48, .71], [0, .45, 1.07], [0, .14, 1.32]], .12, { color: '#548f93', kind: 'wet' }, 6);
      break;
    case 'wheel':
      k.tube(Array.from({ length: 13 }, (_, i) => [Math.sin(i * Math.PI / 6) * .73, .77 + Math.cos(i * Math.PI / 6) * .73, 0]), .10, oak, 6);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        k.log([0, .77, 0], [Math.sin(a) * .81, .77 + Math.cos(a) * .81, 0], .049, .047, cut, 5);
      }
      break;
    case 'ornament': k.rock(0, .17, 0, .24, .17, .25, clay, 8); break;
    case 'path':
      for (let i = 0; i < 5; i++) k.rock(k.r(-.53, .53), .007, k.r(-.29, .29), k.r(.17, .39), .032, k.r(.16, .28), stone, 6);
      break;
    case 'hedge':
      for (let i = -2; i <= 2; i++) k.rock(i * .5, .64, 0, .47, .74, .46, leaf, 8);
      break;
  }
  return k.build();
}
