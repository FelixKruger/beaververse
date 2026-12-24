import type { Placement } from '../../shared/home.ts';

/** An unconnected channel has its own spring. A closed gate dries the run in front. */
export function dryRun(parts: readonly Placement[], open: (id:string)=>boolean) {
  const dry = new Set<string>();
  const queue = parts.filter(p=>p.piece==='gate' && !open(p.id));
  const run = parts.filter(p=>p.piece==='flume' || p.piece==='wheel' || p.piece==='spout');
  for (const p of queue) {
    const angle = p.turn*Math.PI/12, [x,y,z] = p.at;
    for (const q of run) {
      if (dry.has(q.id) || Math.abs(q.at[1]-y)>1) continue;
      const dx = q.at[0]-x, dz = q.at[2]-z;
      const along = dx*Math.sin(angle)+dz*Math.cos(angle);
      const across = dx*Math.cos(angle)-dz*Math.sin(angle);
      if (along<1 || along>4.6 || Math.abs(across)>1.1) continue;
      dry.add(q.id);
      if (q.piece==='flume' || q.piece==='spout') queue.push(q);
    }
  }
  return dry;
}
