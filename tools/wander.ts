import { Me } from '../src/play/me.ts';
import type { Ground } from '../src/play/me.ts';
import { FOLK_DECKS, FOLK_SOLIDS } from '../shared/folk-map.ts';
import { folkNavigation } from '../shared/folk.ts';
import { creekDistance, DAM, groundHeight, inTown, CREEK_LEVEL } from '../shared/plan.ts';
import { inPond, POND } from '../shared/pond.ts';
import { Walk } from '../shared/walk.ts';

export function wander(minutes = 30) {
  const walk = new Walk(groundHeight); walk.add(FOLK_DECKS, FOLK_SOLIDS);
  const floor: Ground = {
    walk, gravity: 1, springs: true, inside: inTown,
    water: (x, z) => inPond(x, z, -0.05) ? POND.water
      : Math.hypot(x, z - DAM.z) > DAM.outer - 0.2 && Math.abs(Math.atan2(x, DAM.z - z)) < 1.5 ? DAM.lake
      : creekDistance(x, z) < 2 && groundHeight(x, z) < CREEK_LEVEL - 0.12 ? CREEK_LEVEL : null,
  };
  const nav = folkNavigation(), points = nav.graph.points;
  let stuck = 0, hops = 0, meters = 0, finished = 0, seed = 19;
  const examples: number[][] = [], pick = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return points[seed % points.length]!; };
  for (let who = 0; who < 6; who++) {
    const me = new Me({ splash() {}, land() {}, slap() {}, hop() {}, launch() {} });
    me.place(...pick(), 0);
    let path = nav.path([me.at.x, me.at.y, me.at.z], pick(), []), leg = 0, since = 0, idle = 0, jumpAt = -99;
    for (let frame = 0; frame < minutes * 60 * 30; frame++) {
      const point = path[leg], beforeX = me.at.x, beforeZ = me.at.z;
      if (point) {
        const dx = point[0] - beforeX, dz = point[2] - beforeZ;
        const yaw = Math.atan2(dx, dz);
        const gap = Math.hypot(dx, dz);
        if (gap < 0.24 && Math.abs(point[1] - me.at.y) < 0.55) { leg++; since = 0; idle = 0; }
        if (idle === 20 && frame - jumpAt > 36) { me.jump(); jumpAt = frame; hops++; }
        if (frame - jumpAt === 10) me.jumpRelease();
        me.step(1 / 30, { x: 0, y: Math.min(0.53, 0.15 + gap * 0.8) }, yaw, floor);
        const step = Math.hypot(me.at.x - beforeX, me.at.z - beforeZ);
        idle = step < 0.014 ? idle + 1 : 0;
        meters += step;
        since++;
      }
      if (!point || since > 270) {
        if (since > 270) { stuck++; if (examples.length < 10) examples.push([me.at.x, me.at.y, me.at.z, ...point!].map(n => Math.round(n * 100) / 100)); }
        else if (path.length) finished++;
        path = nav.path([me.at.x, me.at.y, me.at.z], pick(), []); leg = 0; since = 0; idle = 0;
      }
    }
  }
  return { beavers: 6, minutesEach: minutes, meters: Math.round(meters), finished, hops, stuck, examples };
}
