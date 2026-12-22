// A spring and a narrow worn bed, found by walking downhill through the same land used by the feet.
import { EarthField, EARTH_N } from './earth.ts';
import type { Isle } from './isle.ts';
import { landingAt, makeShape, plant } from './isle-land.ts';

export function withSpring(isle: Isle, channel: boolean, besideLanding = false): Isle {
  const e = new EarthField(isle), shape = makeShape(isle), [hx, hz] = shape.heart;
  let cell = e.cell(hx + 3, hz + 3);
  if (besideLanding) {
    // A short brook beside the walk from the boat. Leave the landing itself untouched.
    const [x, z] = landingAt(shape, shape.height, isle.water.level), [dx, dz] = shape.approach.dir;
    const trees = plant(isle, shape);
    let best = -Infinity;
    for (const side of [-4.5, 4.5]) {
      const candidate = e.cell(x + 8 * dx + side * dz, z + 8 * dz - side * dx);
      if (e.protected[candidate] || e.bed[candidate]! < isle.water.level + 1) continue;
      const [sx, sz] = e.point(candidate);
      const wooded = trees.some(t => Math.hypot(t.x - sx, t.z - sz) < 3);
      const fall = e.bed[candidate]! - e.at(sx - dx * 3, sz - dz * 3) - (wooded ? 2 : 0);
      if (fall > best) { cell = candidate; best = fall; }
    }
  }
  if (e.protected[cell] || e.bed[cell]! < isle.water.level + 1) cell = e.base.reduce((best, y, i) => !e.protected[i] && y > e.base[best]! ? i : best, cell);
  const spring = cell, visited = new Set<number>();
  if (channel) for (let t = 0; t < 160 && !visited.has(cell); t++) {
    visited.add(cell); const [x, z] = e.point(cell);
    for (let k = 0; k < (besideLanding ? 1 : 3); k++) e.apply(e.paw('dig', x, z, e.step * 1.7));
    if (e.base[cell]! < isle.water.level - 0.2) break;
    const neighbours = [-EARTH_N, EARTH_N, -1, 1, -EARTH_N - 1, -EARTH_N + 1, EARTH_N - 1, EARTH_N + 1].map(o => cell + o).filter(i => i > EARTH_N && i < e.base.length - EARTH_N && !visited.has(i) && !e.protected[i]);
    const next = neighbours.sort((a, b) => e.base[a]! - e.base[b]!)[0]; if (next === undefined) break; cell = next;
  }
  return { ...isle, earth: { ...e.earth, springs: [{ cell: spring, rate: 1.6 }] } };
}
