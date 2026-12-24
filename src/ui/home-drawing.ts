import { Color } from 'three';
import type { Piece } from '../../shared/home.ts';
import { pieceShape } from '../home/pieces.ts';

const drawings = new Map<Piece, HTMLCanvasElement>();

/** A tiny axonometric drawing made from the actual piece, lit from the upper left. */
export function drawing(item: Piece) {
  const cached = drawings.get(item);
  if (cached) return cached;
  const paper = document.createElement('canvas');
  paper.width = 144; paper.height = 112;
  paper.setAttribute('aria-hidden','true');
  const ctx = paper.getContext('2d')!;
  const shape = pieceShape(item,91), {position:p,normal:n,color} = shape.attributes;
  const vertices = Array.from({length:p.count},(_,i)=>{
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    return {x:x*.91-z*.415,y:-y*.89+x*.19+z*.41,d:x*.37+y*.45+z*.81};
  });
  const xs = vertices.map(v=>v.x), ys = vertices.map(v=>v.y);
  const width = Math.max(...xs)-Math.min(...xs), height = Math.max(...ys)-Math.min(...ys);
  const scale = Math.min(132/width,98/height);
  ctx.translate(72-(Math.min(...xs)+width/2)*scale,56-(Math.min(...ys)+height/2)*scale);
  ctx.scale(scale,scale);
  ctx.lineWidth = 1/scale;
  const idx = shape.index!.array, ink = new Color();
  const faces = [];
  for (let i=0;i<idx.length;i+=3) {
    const j=idx[i], a=vertices[j], b=vertices[idx[i+1]], c=vertices[idx[i+2]];
    if ((b.x-a.x)*(c.y-a.y) > (c.x-a.x)*(b.y-a.y)) continue;
    const light = .88 + .56*n.getY(j) + .24*n.getZ(j) - .36*n.getX(j);
    const fill = '#' + ink.fromBufferAttribute(color,j).multiplyScalar(light).getHexString();
    faces.push({a,b,c,fill,d:a.d+b.d+c.d});
  }
  for (const {a,b,c,fill} of faces.sort((a,b)=>a.d-b.d)) {
    ctx.fillStyle = ctx.strokeStyle = fill;
    ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.lineTo(c.x,c.y); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  shape.dispose();
  drawings.set(item,paper);
  return paper;
}
