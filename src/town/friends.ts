// A fingerpost where the boats leave. One arm points at real friends, in our own lettering: a wave across the water, not a partnership.
import { Group, Mesh } from 'three';
import type { Part } from '../contract.ts';
import { damPoint, DAM, PLACES } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { lines } from '../game/lines.ts';
import { face } from './flop-cards.ts';

/** By the town side rail of the crest, a few steps before the dock and out of its way. */
export const POST: P3 = damPoint(PLACES.dock.angle + 0.1, DAM.inner + 0.62, DAM.crest);
const W = 1.72, H = 0.4, TIP = 0.3;

/** A board with a pointed end, painted on both sides so it reads from the boat too. */
function arm(big: string, small: string, tone: string) {
  const group = new Group(), k = new Kit(big.length * 7 + 3), px = 640, py = Math.round((px * H) / W), point = (TIP / W) * 512;
  k.block(-TIP / 2, 0, 0, W - TIP, H, 0.07, { color: tone, kind: 'wood' });
  for (const s of [-1, 1]) k.beam([W / 2 - TIP, s * (H / 2 - 0.045), 0], [W / 2 - 0.03, 0, 0], 0.09, 0.07, { color: tone, kind: 'wood' });
  for (const y of [-0.1, 0.1]) k.rock(-W / 2 + 0.13, y, 0.04, 0.024, 0.024, 0.016, { color: '#dcb669', kind: 'brass' }, 6);
  group.add(new Mesh(k.build(), paint({ local: true })));
  for (const side of [1, -1]) {
    // The outline is given in the 512 by 360 square that face() cuts from.
    const rim = side > 0 ? [[0, 0], [512 - point, 0], [512, 180], [512 - point, 360], [0, 360]] : [[0, 180], [point, 0], [512, 0], [512, 360], [point, 360]];
    const { g, mesh, map } = face(W, H, px, rim), h = g.canvas.height;
    const light = g.createLinearGradient(0, 0, 0, h);
    light.addColorStop(0, '#a5713f'); light.addColorStop(1, tone);
    g.fillStyle = light; g.fillRect(0, 0, px, h);
    for (let y = 3; y < h; y += 7) { g.strokeStyle = y % 3 ? '#2b150d30' : '#ffce8a26'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(px * 0.3, y + k.r(-9, 9), px * 0.7, y + k.r(-9, 9), px, y + 2); g.stroke(); }
    const mid = px / 2 - side * point * 0.5;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#ffdca766'; g.shadowOffsetY = 2; g.fillStyle = '#2a130b';
    g.font = `bold ${Math.round(py * (small ? 0.46 : 0.52))}px Georgia`; g.fillText(big, mid, h * (small ? 0.36 : 0.54), px - point * 1.9);
    if (small) { g.font = `italic bold ${Math.round(py * 0.27)}px Georgia`; g.fillText(small, mid, h * 0.75, px - point * 1.9); }
    map.needsUpdate = true;
    mesh.position.z = side * 0.041; if (side < 0) mesh.rotation.y = Math.PI;
    group.add(mesh);
  }
  return group;
}

export function buildFriends(): Part {
  const group = new Group(), k = new Kit(2025), pole = { color: '#6a4a35', kind: 'bark' as const, moss: 0.35 };
  k.log([0, -0.3, 0], [0.05, 3.05, 0.02], 0.12, 0.09, pole, 8);
  k.rock(0.05, 3.1, 0.02, 0.15, 0.09, 0.15, { color: '#9a7046', kind: 'wood' }, 8);
  for (const [i, a] of [0.4, 2.3, 4.4].entries()) k.rock(Math.sin(a) * 0.2, 0.05, Math.cos(a) * 0.2, 0.15 + i * 0.02, 0.1, 0.13, { color: '#8d8a80', kind: 'stone', moss: 0.4 }, 7);
  group.add(new Mesh(k.build(), paint({ local: true })));
  const tones = ['#7d5230', '#6e4a2e', '#75502f'], ways: [y: number, yaw: number][] = [[2.68, 0.12], [2.2, 2.9], [1.74, -0.42]];
  for (const [i, [big, small]] of lines.friends.arms.entries()) {
    const a = arm(big, small, tones[i]!), [y, yaw] = ways[i]!;
    a.position.set(0.04 + Math.cos(yaw) * (W / 2 - 0.1), y, 0.02 - Math.sin(yaw) * (W / 2 - 0.1) + 0.1);
    a.rotation.set(0, yaw, i === 1 ? -0.05 : 0.035);
    group.add(a);
  }
  group.position.set(...POST);
  group.rotation.y = PLACES.dock.angle * -1 + 0.1;
  return { group, solids: [{ x: POST[0], z: POST[2], r: 0.2, y0: POST[1] - 0.3, y1: POST[1] + 3 }], unmirrored: [group] };
}
