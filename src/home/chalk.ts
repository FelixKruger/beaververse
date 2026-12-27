import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, Vector3 } from 'three';
import { ROOFS, WALLS, tall, type Placement } from '../../shared/home.ts';
import { roofRuns } from './roofs.ts';
import type { Lot } from '../../shared/far-places.ts';

const line = new LineBasicMaterial({color:'#ffe8a6',transparent:true,opacity:.84,depthWrite:false});
line.color.multiplyScalar(2.3);
export const chalkLines = () => new LineSegments(new BufferGeometry(),line);

/** Just the carpenter's marks. No triangles, hidden joints or timber grain in the drawing. */
export function outline(lot: Lot, parts: readonly Placement[], at: (lot: Lot,p: Placement['at'])=>Vector3, simplify=false) {
  const pts: number[] = [];
  const plan = parts.length > 1 && parts[0].id !== 'chalk';
  const marks = parts.filter(p=>!plan || (!ROOFS.includes(p.piece) && (!simplify || WALLS.includes(p.piece) || ['gate','stump','chimney','steps','bridge','wheel'].includes(p.piece))));
  const lines = marks.map(part=>({part,width:1,depth:1}));
  if (plan) lines.push(...roofRuns(parts));
  for (const {part:p,width,depth} of lines) {
    const centre = at(lot,p.at), angle = lot.yaw + p.turn*Math.PI/12, c = Math.cos(angle), s = Math.sin(angle);
    function draw(...path: number[][]) {
      for (let i=1;i<path.length;i++) for (const [x,y,z] of [path[i-1],path[i]]) pts.push(centre.x+x*c+z*s,centre.y+y+.06,centre.z+z*c-x*s);
    }
    const piece = p.piece, w = WALLS.includes(piece), roof = ROOFS.includes(piece);
    const r = w || roof || piece === 'footing' || piece === 'deck' ? 1 : piece === 'chimney' ? .24 : .63;
    const h = w ? 1.92 : roof ? 1.16 : piece === 'chimney' ? 1.68 : Math.max(.22,tall(piece)*.45);
    if (piece==='chimney') centre.y-=.61;
    if (piece==='stump' || piece==='planter' || piece==='hearth' || piece==='plunge-hole') {
      const bottom=piece==='planter' ? .39:r*.77, top=piece==='stump' ? .39:r*.92;
      for (const y of [0,h]) draw(...Array.from({length:17},(_,i)=>[Math.sin(i*Math.PI/8)*(y?top:bottom),y,Math.cos(i*Math.PI/8)*(y?top:bottom)]));
      for (const x of [-1,1]) draw([bottom*x,0,0],[top*x,h,0]);
      if (piece==='planter') for (const x of [-1,0,1]) draw([x*.16,h,0],[x*.27,h+.47-Math.abs(x)*.13,0]);
      continue;
    }
    if (!w && !roof) draw([-r,0,-r],[r,0,-r],[r,0,r],[-r,0,r],[-r,0,-r]);
    if (roof) {
      const x=width*1.15,z=depth*1.15, rise=h*(1+.16*Math.min(width,depth));
      draw([-x,0,-z],[x,0,-z],[x,0,z],[-x,0,z],[-x,0,-z]);
      for (const side of [-1,1]) {
        const e=z*side;
        if (piece==='shingle') draw([-x,0,e],[-.12,rise,e],[x,0,e]);
        else draw([-x,0,e],[-x*.76,rise*.65,e*.76],[0,rise,0],[x*.76,rise*.65,e*.76],[x,0,e]);
      }
      if (piece==='shingle') draw([-.12,rise,-z],[-.12,rise,z]);
    } else {
      for (const z of w ? [0] : [-r,r]) draw([-r,0,z],[-r,h,z],[r,h,z],[r,0,z]);
      if (piece === 'round-door' || piece === 'amber-window') {
        const a = piece === 'round-door' ? .85 : .51;
        draw(...Array.from({length:21},(_,i)=>[Math.sin(i*Math.PI/10)*a,1+Math.cos(i*Math.PI/10)*a,.02]));
      }
    }
  }
  return new BufferGeometry().setAttribute('position',new BufferAttribute(new Float32Array(pts),3));
}
