import { yard, green } from './grounds.ts';
import { blossom, cap } from './roofs.ts';
import { Kit } from '../engine/kit.ts';
import type { Look } from '../engine/kit.ts';
import type { Piece } from '../../shared/home.ts';

const oak: Look = { color: '#c57c43', kind: 'wood', vary: .15 };
const bark: Look = { color: '#a95b34', kind: 'bark', vary: .16 };
const cut: Look = { color: '#edb469', kind: 'wood', vary: .12 };
const clay: Look = { color: '#9c573b', kind: 'stone', moss: .1, vary: .12 };
const stone: Look = { color: '#8f8b74', kind: 'stone', moss: .35, vary: .2 };
const leaf: Look = { color: '#82a63c', kind: 'leaf', vary: .16 };
const amber: Look = { color: '#ffad45', kind: 'glow', glow: 1.18, phase: 0 };
const dark: Look = { color: '#493321', kind: 'wood' };
const rope: Look = { color: '#b18c58', kind: 'cloth' };

function frame(k: Kit, window: boolean): void {
  const r = window ? .56 : .88, cy = window ? 1.09 : .95;
  for (let i = 0; i < 7; i++) {
    const y = .16 + i * .28;
    const end = Math.abs(y - cy) < r ? Math.sqrt(r * r - (y - cy) ** 2) : (!window && y < cy ? r * .84 : 0);
    k.log([-1.05, y, -.01], [-end, y + k.r(-.013, .013), -.01], .163, .16, bark, 6);
    k.log([end, y, -.01], [1.08, y + k.r(-.012, .012), -.01], .16, .164, bark, 6);
  }
  k.board(0,1.94,0,2.08,.18,.32,oak);
  const points = Array.from({ length: 15 }, (_, i) => {
    const a = Math.PI * 2 * i / 14;
    return [Math.sin(a) * r * 1.04, Math.max(window ? .48 : .09, cy + Math.cos(a) * r), .147] as [number, number, number];
  });
  k.tube(points, window ? .093 : .123, cut, 6);
  if (window) {
    k.at(0, cy, .12, 0, () => k.turned([[0,-.035],[r,-.035],[r,.035],[0,.035]], amber, 18), Math.PI / 2);
    k.board(0, cy, .2, .058, 1.14, .097, dark);
    k.board(0, cy, .2, 1.14, .058, .097, dark);
    k.board(0, .49, .21, 1.33, .11, .36, cut);
    for (let i = 0; i < 6; i++) {
      const x = -.53 + i * .21;
      k.rock(x, .54, .34, .18, .085, .13, leaf, 5);
      blossom(k, x, .63, .39, i);
    }
  } else {
    k.board(0, .08, .23, 1.7, .14, .65, cut);
    // A split round door, both leaves folded open. Brass latch and a spare key.
    for (const s of [-1, 1]) k.at(s * .9, .96, .18, s * .77, () => {
      for (let j = 0; j < 4; j++) k.board(s * (.06 + j * .1), 0, .08, .11, 1.38 - j * .19, .1, { color: '#268481', kind: 'wood' });
      for (const y of [-.37,.37]) k.board(.19*s,y,.16,.41,.065,.065, dark);
      k.rock(s*.32,0,.17,.076,.076,.072,cut,5);
    });
    k.tube(points.map(([x,y]) => [x * .91, cy + (y - cy) * .92, .205]), .027, amber, 5);
    k.lantern(-.96, 1.49, .48, .84, 0);
    for (const x of [-.75, .76]) k.beam([x, .08, .18], [x * .82, .75, .14], .18, .19, oak);
  }
}

export function pieceShape(piece: Piece | 'bay' | 'bell' | 'dry' | 'spill' | 'shore' | 'yard' | 'green' | 'sluice' | 'path' | 'stake' | 'hedge' | 'far' | 'lawn' | 'carrier' | 'leg', seed: number) {
  const k = new Kit(seed);
  switch (piece) {
    case 'yard': yard(k); break;
    case 'green': green(k); break;
    case 'sluice':
      for (let i = -2; i <= 2; i++) k.board(i * .24, .43, .04, .232, .84, .14, cut);
      k.board(0,.62,.12,1.3,.12,.08,bark);
      break;
    case 'lawn':
      k.block(0, -.12, 0, 8.45, .25, 8.55, { color: '#788349', kind: 'stone', moss: .5 }, .16, .24);
      break;
    case 'carrier':
      k.rock(0, .27, 0, .12, .11, .12, amber, 7);
      k.log([-.38, .08, 0], [.38, .09, 0], .09, .062, cut, 6);
      break;
    case 'leg': k.log([0, -1, 0], [.018, 0, .016], .125, .092, bark, 6); break;
    case 'footing':
      k.board(0, .028, 0, 2.04, .11, 2.04, oak);
      for (let i = 0; i < 5; i++) k.board(-.8+.4*i,.085,0,.39,.041,2,oak);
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
    case 'bay':
      // A joined pair gets one deep window seat, leaded lights and two open shutters.
      for (let i=0;i<7;i++) {
        const y=.15+i*.285, edge=i<2 || i===6 ? 0 : 1.23;
        for (const s of [-1,1]) k.log([s*2.08,y,0],[s*edge,y,0],.164,.16,bark,6);
      }
      k.board(0,1.13,.07,2.5,1.15,.12,amber);
      for (const s of [-1,1]) {
        k.board(s*1.25,1.13,.18,.13,1.32,.15,cut);
        k.board(s*.44,1.13,.2,.07,1.14,.08,dark);
        k.at(s*1.29,1.13,.2,-s*.34,()=>{
          for (let j=0;j<3;j++) k.board(s*(.09+j*.18),0,0,.17,1.1,.08,{color:'#307c7b',kind:'wood'});
          for (const y of [-.38,.38]) k.board(s*.27,y,.06,.57,.076,.064,cut);
        });
      }
      k.board(0,1.31,.19,2.48,.07,.12,dark);
      k.board(0,1.76,.17,2.72,.14,.23,oak);
      k.board(0,.55,.25,2.78,.13,.5,cut);
      for (let i=0;i<12;i++) {
        const x = i*.22-1.21;
        k.rock(x,.63,.42,.17,.12,.16,leaf,5);
        if (i%2) blossom(k,x,.74,.51,i);
      }
      break;
    case 'bell':
      k.beam([-.31,1.59,-.18],[-.25,1.55,.72],.13,.16,oak);
      k.tube([[-.25,1.56,.56],[-.25,1.32,.56]],.056,dark,6);
      k.at(-.25,1.3,.56,0,()=>{
        k.turned([[.45,-.55],[.46,-.48],[.33,-.38],[.24,-.04],[.13,.04],[0,.04]],{color:'#ffb634',kind:'brass'},12);
        k.rock(0,-.58,0,.13,.19,.13,dark,6);
      });
      break;
    case 'amber-window': frame(k, true); break;
    case 'stick-dome': case 'shingle': case 'turf': case 'boat-roof': cap(k, piece); break;
    case 'far':
      k.board(0, -.5, 0, 1.9, 1, 1.9, oak);
      k.turned([[1.39,0],[1.26,.32],[.21,1],[0,1]], clay, 8);
      for (const x of [-.51,.51]) k.board(x,-.44,.96,.35,.46,.045,amber);
      break;
    case 'chimney':
      k.board(0,-.57,0,.49,1.19,.52,clay);
      for (let i = 0; i < 4; i++) k.block(i * .043, .1 + i * .215, 0, .46 - i * .02, .24, .49, i % 2 ? stone : clay, .048);
      k.block(.14, .93, 0, .53, .12, .56, stone);
      k.rock(.14, .99, 0, .155, .012, .145, dark, 8);
      // One plump redbreast is trying to keep its toes warm.
      k.rock(.34,1.13,.22,.19,.19,.17,{color:'#485274'},6);
      k.rock(.35,1.11,.35,.14,.142,.072,{color:'#f88639'},6);
      k.tube([[.22,1.2,.33],[.058,1.18,.41]],t=>.064-.059*t,cut,6);
      k.rock(.29,1.23,.36,.036,.036,.03,dark,5);
      k.tube([[.43,1.08,.17],[.7,1.32,.12]],t=>.084-.055*t,dark,5);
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
    case 'bark-wall':
      for (let i = -2; i <= 2; i++) {
        const x = i * .41, z = .34 - x * x * .42;
        k.log([x,-.12,z+.15],[x*.98,2.09,z],.32,.24,bark,7);
        k.tube([[x,1.9,z+.21],[x+.03,.45,z+.36],[x*1.25,.03,z+1.02]], t => .09 + t*.1, dark, 5);
      }
      break;
    case 'bank':
      k.rock(0,.14,0,1.49,1.8,1.74,leaf,10);
      for (let i=0;i<10;i++) {
        const x=k.r(-.82,.82), z=k.r(-1.36,1.36);
        const y=.14+1.8*Math.sqrt(Math.max(0,1-(x/1.49)**2-(z/1.74)**2));
        k.rock(x,y,z,.25,.16,.21,leaf,5);
        blossom(k,x,y+.146,z+.05,i);
      }
      break;
    case 'bridge':
      for (let i = -3; i <= 3; i++) k.board(i*.29, i*i*.016-.13, 0, .28,.135,1.32, oak);
      for (const s of [-1,1]) {
        for (const x of [-.96,.96]) k.tube([[x,-.09,s*.58],[x,.95,s*.58]],.063,bark,6);
        for (const y of [0,.86]) k.tube([[-1,y,s*.58],[0,y-.28,s*.58],[1,y,s*.58]],.049,rope,5);
        for (const x of [-.51,0,.51]) {
          const y = .58+Math.abs(x)*.28;
          k.tube([[x,y,s*.58],[x,y-.78,s*.58]],.026,rope,4);
          if (s>0) k.at(x,y-.14,.61,.16,()=>k.board(0,0,0,.28,.29,.035,{color:x===0?'#ffe578':'#d95735',kind:'cloth'}),0,-x*.36);
        }
      }
      break;
    case 'pool':
      k.tris([-1,.106,-1,-1,.106,1,1,.106,1,1,.106,-1], [0,1,0,0,1,0,0,1,0,0,1,0], [0,0,0,1,1,1,1,0], [0,1,2,0,2,3],{color:'#347d89',kind:'wet',vary:0});
      break;
    case 'shore':
      for (let i=0;i<4;i++) {
        const x = -.78 + i*.5;
        k.rock(x,.074,0,.38,k.r(.19,.32),.32,i%2 ? stone : leaf,5);
        if (i===0) for (const u of [-1,1]) k.tube([[x,0,.01],[x+u*.11,.54,-.04]], .028, leaf, 4);
      }
      break;
    case 'steps':
      for (let i = 0; i < 8; i++) k.board(0, .13 + i * .25, .89 - i * .25, 1.65, .25, .32, oak);
      break;
    case 'post': k.log([0, -1.5, 0], [.045, 2.03, -.025], .15, .11, bark, 8); break;
    case 'low-rail':
      for (const x of [-.78, .8]) k.log([x, -.02, 0], [x, .75, 0], .09, .07, bark, 6);
      k.log([-.99, .63, 0], [.99, .68, 0], .073, .085, oak, 6);
      break;
    case 'woven-wall':
      k.board(0,.99,-.09,2,2,.082,oak);
      for (let i = -4; i <= 4; i++) k.log([i * .24, .02, 0], [i * .24 + .04, 1.98, .018], .057, .034, bark, 5);
      for (let i = 0; i < 10; i++) {
        const y = .16 + i * .18;
        k.tube(Array.from({ length: 9 }, (_, j) => [(j - 4) * .25, y + j * .005, (i + j) % 2 ? .075 : -.075]), .052, i > 6 ? cut : oak, 5);
      }
      break;
    case 'stone-wall':
      k.board(0,.99,-.07,2,2,.14,stone);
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
        k.rock(x * 1.1, y-.13, z * 1.16, .12,.045,.08,leaf,5);
        blossom(k,x*1.1,y,z*1.16,i);
        k.rock(x*1.1,y,z*1.16+.06,.041,.041,.028,{color:'#ffbe2e'},5);
      }
      break;
    case 'sign':
    case 'stake':
      if (piece === 'stake') {
        k.tube([[0,1.1,0],[0,2,0]],.045,bark,5);
        k.at(.33,1.81,0,0,()=>k.board(0,0,0,.68,.38,.05,{color:'#f16b33',kind:'cloth'}),0,-.15);
        k.lantern(0,2.1,0,.84,0);
      }
      k.log([0, -.1, 0], [.05, 1.26, .025], .078, .055, oak, 6);
      k.board(.01, 1.01, .071, piece === 'sign' ? .92 : 2.1, .49, .093, piece==='sign'?cut:bark);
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
      k.board(0,.37,-.57,2,.73,1,{color:'#4499bd',kind:'wet'});
      for (let i = 0; i < 4; i++) k.log([-1.04, .15 + .25 * i, .18 - i * .086], [1.03, .15 + .25 * i, .05 - i * .086], .17, .14, bark, 7);
      break;
    case 'gate':
      k.board(0,.37,-.54,1.33,.73,.98,{color:'#48abc1',kind:'wet'});
      for (const x of [-.73, .73]) k.log([x, 0, 0], [x, 1.24, 0], .11, .09, oak, 7);
      k.board(0, .93, 0, 1.32, .28, .16, cut);
      k.beam([-.76, 1.09, 0], [.77, 1.09, 0], .13, .19, oak);
      break;
    case 'spill':
      k.tube([[0,.66,-.09],[0,.64,.24],[0,.62,.54],[0,.61,.99]],.21,{color:'#73d8de',kind:'wet'},7);
      break;
    case 'dry':
    case 'flume':
    case 'spout':
      if (piece !== 'dry') k.board(0,.61,0,.59,.098,2.02,{color:'#65cddd',kind:'wet'});
      if (piece === 'spout') {
        k.tube([[0,.59,.82],[.29,.57,1.06],[.51,.46,1.25],[.64,.1,1.46]],.178,{color:'#79ddef',kind:'wet'},8);
        for (let i=0;i<9;i++) k.rock(.64+k.r(-.32,.32),k.r(.13,.26),1.46+k.r(-.2,.2),.13,.073,.091,{color:'#c9ffff',kind:'wet'},5);
      }
      k.board(0,.52,0,.66,.12,2.06,oak);
      for (const x of [-.33, .33]) k.beam([x, .68, -.99], [x, .68, 1], .1, .23, cut);
      for (const z of [-.83,.83]) k.board(0,.25,z,.22,.52,.17,bark);
      break;
    case 'wheel':
      k.tube(Array.from({ length: 13 }, (_, i) => [Math.sin(i * Math.PI / 6) * .73, .77 + Math.cos(i * Math.PI / 6) * .73, 0]), .10, oak, 6);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        k.tube([[0,.77,0],[Math.sin(a)*.81,.77+Math.cos(a)*.81,0]],.055,cut,6);
        k.at(Math.sin(a)*.78,.77+Math.cos(a)*.78,0,0,()=>k.board(0,0,0,.23,.18,.57,oak),0,-a);
      }
      k.tube([[0,.77,-.64],[0,.77,.36]], .122, bark, 8);
      k.tube([[0,.77,.36],[0,.77,.41]],.17,cut,9);
      k.rock(0,.77,.44,.075,.075,.058,dark,6);
      break;
    case 'ornament': k.rock(0, .17, 0, .24, .17, .25, clay, 8); break;
    case 'path':
      k.rock(0,.029,0,.91,.071,.82,{color:'#cd9d60',kind:'stone'},7);
      for (const x of [-.31,.31]) k.rock(x,.075,k.r(-.16,.16),.33,.05,.39,stone,6);
      break;
    case 'hedge':
      for (let i = -2; i <= 2; i++) k.rock(i * .5, .64, 0, .47, .74, .46, leaf, 8);
      break;
  }
  return k.build();
}
