import { POND } from '../../shared/pond.ts';
import { DAM, PLACES, TREE, dockPoint } from '../../shared/plan.ts';
import type { PulseDay } from '../../shared/pulse.ts';
import { h } from '../ui/dom.ts';
import { words } from './words.ts';

export function townMap(day: PulseDay): HTMLElement {
  const canvas = h('canvas', { class: 'map', width: 640, height: 330, role: 'img', 'aria-label': words.map });
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const [w, h] = [canvas.width, canvas.height], locations = [day.stood, day.left].flatMap(q => Object.keys(q)).map(k => k.split(',').map(Number));
    const [dockX, , dockZ] = dockPoint();
    const spanX = Math.max(46, ...locations.map(([x]) => Math.abs(x! * 8 + 4) + 8));
    const zLow = Math.min(dockZ - 8, -34, ...locations.map(([, z]) => z! * 8 - 8)), zHigh = Math.max(52, ...locations.map(([, z]) => z! * 8 + 16));
    const scale = Math.min((w - 32) / (spanX * 2), (h - 26) / (zHigh - zLow));
    const point = (x: number, z: number): [number, number] => [w / 2 + x * scale, h / 2 + (z - (zHigh + zLow) / 2) * scale];
    const patch = (x: number, z: number, rx: number, rz: number, fill: string, edge?: string) => {
      ctx.beginPath(); ctx.ellipse(...point(x, z), rx * scale, rz * scale, 0, 0, 2 * Math.PI);
      ctx.fillStyle = fill; ctx.fill();
      if (edge) { ctx.strokeStyle = edge; ctx.stroke(); }
    };
    ctx.fillStyle = '#283044'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#526477'; ctx.lineWidth = 1; ctx.globalAlpha = .32;
    for (let x = -128; x <= 128; x += 8) {
      ctx.beginPath(); ctx.moveTo(...point(x, zLow)); ctx.lineTo(...point(x, zHigh)); ctx.stroke();
    }
    for (let z = -128; z <= 128; z += 8) {
      ctx.beginPath(); ctx.moveTo(...point(-spanX, z)); ctx.lineTo(...point(spanX, z)); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    patch(0, DAM.z, DAM.outer + 2, DAM.outer + 2, '#3a514e', '#88a18a');
    patch(TREE.x, TREE.z, 13, 13, '#4b604f', '#657b60');
    patch(TREE.x, TREE.z, 9, 9, '#57493e', '#b49870');
    patch(0, 0, POND.b, POND.a, '#365b72', '#92acc1');
    ctx.strokeStyle = '#a08d69'; ctx.lineWidth = Math.max(1, scale * .7); ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(...point(PLACES.workshop.x, PLACES.workshop.z));
    for (const q of [PLACES.fire, { x: -1, z: 12 }, PLACES.footbridge, PLACES.wishTree]) ctx.lineTo(...point(q.x, q.z));
    ctx.stroke(); ctx.setLineDash([]);
    const peak = Math.max(1, ...Object.values(day.stood));
    for (const [k, count] of Object.entries(day.stood)) {
      const [x, z] = k.split(',').map(Number), [px, py] = point(x! * 8 + 4, z! * 8 + 4);
      const size = 8 * scale, glow = ctx.createRadialGradient(px, py, 0, px, py, size);
      glow.addColorStop(0, `rgba(253,188,105,${.22 + .7 * Math.sqrt(count / peak)})`);
      glow.addColorStop(1, 'rgba(253,188,105,0)');
      ctx.fillStyle = glow; ctx.fillRect(px - size, py - size, size * 2, size * 2);
    }
    for (const [k, count] of Object.entries(day.left)) {
      const [x, z] = k.split(',').map(Number);
      ctx.strokeStyle = '#ffd9aa'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(...point(x! * 8 + 4, z! * 8 + 4), 4 + Math.min(Math.sqrt(count) * 1.8, 8), 0, 2 * Math.PI); ctx.stroke();
    }
    ctx.font = '600 19px Candara, sans-serif'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#253044'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.fillStyle = '#fff1d7';
    for (const [name, x, z] of [['Pond', 3, -1], ['Tree', TREE.x + 3, TREE.z - 3], ['Workshop', PLACES.workshop.x - 8, PLACES.workshop.z + 6], ['Dock', dockX, dockZ]] as const) {
      ctx.strokeText(name, ...point(x, z)); ctx.fillText(name, ...point(x, z));
    }
  }
  return h('figure', {}, canvas, h('figcaption', { class: 'legend' }, h('span', {}, h('i', { class: 'dot' }), words.stayed), h('span', {}, h('i', { class: 'dot exit' }), words.left)));
}
