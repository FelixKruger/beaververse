// Lettering cut into the dark heartwood. One texture per sign, including both sides of the board.
import { Group, Mesh } from 'three';
import type { Flop } from '../../shared/flop.ts';
import type { P3 } from '../../shared/plan.ts';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { lines } from '../game/lines.ts';
import { face } from './flop-cards.ts';

export function timber(at: P3, yaw: number, message?: string) {
  const group = new Group(), k = new Kit(962), board = !message;
  const w = board ? 3.62 : 2.64, h = board ? 2.13 : 1.04;
  const { g, mesh, map } = face(w, h, board ? 1024 : 512);
  const W = g.canvas.width, H = g.canvas.height;
  const oak = { color: '#824a2c', kind: 'wood' as const }, bark = { color: '#643b2c', kind: 'bark' as const, moss: 0.4 };
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + 0.08);
    k.log([x - s * 0.09, -h / 2 - (board ? 2.1 : at[1] > 10 ? 0.94 : 1.3), 0], [x, h / 2 + 0.21, 0], 0.15, 0.105, bark, 8);
    k.beam([-x - 0.19, s * (h / 2 + 0.04), 0], [x + 0.19, s * (h / 2 + 0.04), 0], 0.21, 0.14, oak);
    for (const r of [-1, 1]) k.rock(x, h * r * 0.5, 0.12, 0.057, 0.057, 0.037, { color: '#dcb669', kind: 'brass' }, 6);
  }
  k.block(0, 0, 0, w + 0.08, h + 0.08, 0.16, oak);
  if (board) {
    k.log([-0.36, h / 2 + 0.12, 0], [0.36, h / 2 + 0.12, 0], 0.16, 0.14, oak);
    k.lantern(0, h / 2 + 0.73, 0, 1.32, 0.55);
  }
  const back = mesh.clone();
  mesh.position.z = 0.089; back.position.z = -0.089; back.rotation.y = Math.PI;
  group.add(new Mesh(k.build(), paint({ local: true })), mesh, back);
  group.position.set(...at); group.rotation.y = yaw;

  function write(best: Flop[], title = lines.flop.tonight): void {
    const rows = board ? 4 : 2, step = H / rows;
    const light = g.createRadialGradient(W / 2, 0, 0, W / 2, 0, W * 0.7);
    light.addColorStop(0, '#8b4824'); light.addColorStop(1, '#381c19');
    g.fillStyle = light; g.fillRect(0, 0, W, H);
    for (let i = 0; i < H; i += 4) {
      g.strokeStyle = i % 12 ? '#24111136' : '#ffb57424'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, i); g.bezierCurveTo(W * 0.27, i + k.r(-25, 25), W * 0.63, i + k.r(-29, 29), W, i + 3); g.stroke();
    }
    g.textBaseline = 'middle';
    g.shadowBlur = 0; g.shadowOffsetY = -4; g.shadowColor = '#1b0906';
    for (let i = 0; i < rows; i++) {
      g.fillStyle = '#2b1310'; g.fillRect(0, i * step, W, 5);
      g.fillStyle = '#e09959'; g.fillRect(0, i * step + 5, W, 1);
      g.fillStyle = board && i === 0 ? '#ffcb6b' : '#fff0bb';
      g.font = 'bold ' + step * 0.79 + 'px Georgia';
      const y = (i + 0.55) * step;
      g.textAlign = 'center';
      const item = best[i - 1];
      if (item) {
        g.textAlign = 'left'; g.fillText(item.name, W * 0.038, y, W * 0.715);
        g.textAlign = 'right'; g.fillStyle = '#ffd36d'; g.fillText(item.score.toFixed(1), W * 0.966, y, W * 0.198);
      } else {
        const text = message ? message.split('\n')[i] : !i ? title : !best.length ? lines.flop.empty.split('\n')[i - 1] : '';
        g.fillText(text ?? '', W / 2, y, W * 0.91);
      }
    }
    map.needsUpdate = true;
  }
  write([]);
  return { group, write };
}
