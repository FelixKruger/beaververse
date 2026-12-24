import { Kit, type Look } from '../engine/kit.ts';
import type { V3 } from '../engine/sdf.ts';
import { ROOFS, type Placement, type Piece } from '../../shared/home.ts';

// Draw one cap across matching neighbours. The chalk drawing uses the same joints.
export function roofRuns(parts: readonly Placement[]) {
  const key = (p: Placement, x: number, z: number) => [p.piece,p.paint,p.turn,p.at[1],x,z].join('/');
  const tiles = new Map(parts.filter(p => ROOFS.includes(p.piece)).map(p => [key(p,p.at[0],p.at[2]),p]));
  const sorted = [...tiles.values()].sort((a,b)=>a.at[2]-b.at[2] || a.at[0]-b.at[0]);
  const runs = [];
  for (const p of sorted) {
    const [x,y,z] = p.at;
    if (!tiles.has(key(p,x,z))) continue;
    let w = 1, d = 1;
    while (tiles.has(key(p,x+w*4,z))) w++;
    while (Array.from({length:w},(_,i)=>tiles.has(key(p,x+i*4,z+d*4))).every(Boolean)) d++;
    for (let i=0;i<w;i++) for (let j=0;j<d;j++) tiles.delete(key(p,x+i*4,z+j*4));
    const across = p.turn % 12 === 6;
    const part: Placement = {...p, at:[x+2*(w-1),y,z+2*(d-1)]};
    runs.push({part, width: across?d:w, depth: across?w:d});
  }
  return runs;
}

const rim: Look = { color: '#e29950', kind: 'wood' };
const moss: Look = { color: '#98ae42', kind: 'leaf', vary: .2 };
const shadow: Look = { color: '#673823', kind: 'bark' };
const slate = ['#445685', '#696099', '#487490', '#7773a3', '#5c658c'];

export function blossom(k: Kit, x: number, y: number, z: number, i: number) {
  const petal = { color: ['#ffedaa', '#ffa69e', '#ffbf37', '#fff5df'][i % 4] };
  k.rock(x, y, z, .057, .055, .057, petal, 4);
  k.rock(x + .065, y + .022, z, .041, .042, .053, petal, 4);
}

// One continuous bent surface per connected rectangle. The offsets between courses
// are real lips, so even a backlit roof has a scalloped edge.
export function cap(k: Kit, kind: Piece) {
  const hull = kind === 'boat-roof', gable = kind === 'shingle', turf = kind === 'turf';
  const n = 32, courses = 6;
  function point(a: number, t: number, lip = 0): V3 {
    const round = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), .46);
    const x = gable ? Math.sin(a)/Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a))) : round(Math.sin(a));
    const z = gable ? Math.cos(a)/Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a))) : round(Math.cos(a));
    const r = 1.23 * (1 - t ** (turf ? 2.25 : 1.78)) + lip;
    const sway = .045 * Math.cos(3 * a + t) + .045 * Math.sin(5 * a);
    const h = 1.52 * t + .04 + sway * (1 - t);
    if (hull) return [x * (1.24 - .23 * t), h * .83 + .21 * x ** 6 - .095, z * r * (1 - .16 * x ** 4)];
    if (gable) return [x * (1.25 * (1 - t) + lip) - .13 * t, h + .22 * t * t, z * 1.21];
    return [x * r - .14 * t, h * (turf ? .64 : 1) + .07 * x, z * r + .09 * t];
  }
  function strip(row: number, top: number, bottom: number, over: number, look: Look) {
    for (let i = 0; i < n; i++) {
      const a = Math.PI * 2 * (i + (gable ? 0 : row * .5)) / n, b = a + Math.PI * 2 / n;
      const p = point(a, bottom, over), q = point(b, bottom, over), u = point(a, top), v = point(b, top);
      if (row === -1) { p[1] -= .22; q[1] -= .22; }
      if (over > 0) { p[1] -= .034; q[1] -= .034; }
      const dx = q[0] - p[0], dz = q[2] - p[2], dy = u[1] - p[1];
      const normal = [-dz * dy, dz * (u[0] - p[0]) - dx * (u[2] - p[2]), dx * dy];
      k.tris([...p, ...q, ...u, ...v], Array(4).fill(normal).flat(), [0,0,.4,0,0,.45,.4,.45], [0,1,2,1,3,2], look);
      if (row > 0 && !turf) k.tube([p, q], .019, shadow, 4, false);
    }
  }
  strip(-1, 0, 0, 0, shadow);
  for (let j = 0; j < courses; j++) {
    const look: Look = turf ? moss : hull ? { color: j === 1 ? '#ffcf70' : '#c84f35', kind: 'wood' } :
      { color: gable ? slate[j % 5] : ['#b25032','#cf6331','#e48638'][j % 3], kind: 'shingle', vary: .27 };
    strip(j, (j + 1) / courses, j / courses, j ? .045 : 0, look);
  }
  const edge = (t: number) => Array.from({ length: n + 1 }, (_, i) => point(i * Math.PI * 2 / n, t));
  k.tube(edge(0), .071, rim, 6);
  if (gable || hull) {
    if (gable) k.tube([[-.13,1.78,-1.24],[-.13,1.84,0],[-.13,1.78,1.24]],.077,rim,7);
    else k.tube([point(-Math.PI / 2,1),[0,1.2,0],point(Math.PI / 2,1)],.077,rim,7);
    for (const s of [-1, 1]) {
      if (gable) {
        k.tube([[-1.25,.04,s*1.21],[-.13,1.83,s*1.21],[1.25,.04,s*1.21]], .073, rim, 6);
        k.rock(-.08, .79, s*1.22, .23,.29,.035, {color:'#ffb34a',kind:'glow',glow:2.3}, 8);
        k.board(-.08, .79, s*1.255, .036,.56,.035, shadow);
      } else {
        k.tube([[s*1.21,.26,0],[s*1.04,1.6,0],[s*1.25,1.88,0]], .066, rim, 6);
      }
    }
  }
  if (!hull && !gable) for (let i = 0; i < 20; i++) {
    const a = i * 2.399;
    if (!turf) k.tube([point(a,0,.02),point(a+.12,.36,.05),point(a+.3,.68,.04)], t => .032 - t * .023, rim, 4);
    const [x,y,z] = point(a, turf ? k.r(.12,.93) : k.r(.04,.14), -.02);
    k.rock(x,y,z,.175,.105,.14,moss,5);
    if (i % 3 === 0) blossom(k,x,y+.092,z,i);
  }
}
