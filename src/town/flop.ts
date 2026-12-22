import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { tier } from '../engine/quality.ts';
import type { Part, Deck } from '../contract.ts';
import { BOOM, TREE, trunkRadius } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import { MUSHROOMS } from '../../shared/flop.ts';

export function lettering(text: string, at: P3, width: number, height: number, background = '#cfa36c'): Mesh {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d')!; g.fillStyle = background; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#714727'; g.lineWidth = 14; g.strokeRect(8, 8, 1008, 240);
  g.fillStyle = '#30261b'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold ${text.length < 8 ? 160 : 44}px Georgia`;
  const words = text.split('\n'); words.forEach((w, i) => g.fillText(w, 512, 128 + (i - (words.length - 1) / 2) * 62, 970));
  const mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: new CanvasTexture(c) })); mesh.position.set(...at); return mesh;
}

export type FlopClimb = Part & { bounce(index: number): void; load(x: number, y: number, z: number): void };
export function* buildFlopSteps(): Generator<void, FlopClimb> {
  const group = new Group(), decks: Deck[] = [], caps: Mesh[] = [], pulses = new Float32Array(17), stems = new Kit(967), material = paint({ local: true }), low = tier === 'low';
  group.name = 'the Big Flop';
  for (const [i, m] of MUSHROOMS.entries()) {
    const [x, y, z] = m.at, kit = new Kit(930 + i), radius = m.r;
    // Pale gills beneath an ochre lip. The bracket grows back into the bark.
    kit.turned([[0, -0.28], [radius * 0.45, -0.26], [radius, -0.13], [radius, 0], [radius * 0.72, 0.09], [0, 0.13]], { color: m.rest ? '#667745' : '#cb8e45', kind: m.rest ? 'leaf' : 'plain', moss: m.rest ? 0.7 : 0.12 }, low ? 12 : 22);
    kit.turned([[radius * 0.94, -0.02], [radius * 1.01, 0], [radius * 0.96, 0.055]], { color: '#e3bd84', kind: 'glow', glow: 0.16 }, low ? 12 : 22);
    for (let j = 0; j < (low ? 5 : 12); j++) { const a = j * Math.PI * 2 / (low ? 5 : 12); kit.log([0, -0.28, 0], [Math.sin(a) * radius * 0.88, -0.12, Math.cos(a) * radius * 0.88], 0.018, 0.012, { color: '#e3bd84' }, 3); }
    const cap = new Mesh(kit.build(), material); cap.position.set(x, y - 0.04, z); cap.castShadow = cap.receiveShadow = true; caps.push(cap); group.add(cap);
    const anchor = trunkRadius(y - 0.65) * 0.8 / Math.hypot(x - TREE.x, z - TREE.z);
    const stem = stems; stem.log([TREE.x + (x - TREE.x) * anchor, y - 0.65, TREE.z + (z - TREE.z) * anchor], [x, y - 0.24, z], 0.28, 0.32, { color: '#9c754b', kind: 'bark' }, low ? 5 : 8);
    decks.push({ kind: 'disc', x, y, z, r: radius });
    yield;
  }
  group.add(new Mesh(stems.build(), paint()));
  const kit = new Kit(963), board = new Group(), [x, y, z] = BOOM.from, length = BOOM.to[2] - z;
  for (const side of [-1, 0, 1]) kit.beam([side * 0.41, 0, 0], [side * 0.41 - x, 0, length], 0.4, 0.14, { color: side ? '#9c6b3e' : '#cfa36c', kind: 'wood' });
  board.position.set(x, y - 0.08, z); board.add(new Mesh(kit.build(), material)); group.add(board);
  const brace = new Kit(964); brace.log([TREE.x, y - 3.2, TREE.z + trunkRadius(y - 3.2) * 0.8], [0.5, y - 0.22, z + 4], 0.28, 0.17, { color: '#6b4c38', kind: 'bark', moss: 0.3 }, 7);
  brace.lantern(x + 1, y + 1.5, z, 0.7, 0.55);
  group.add(new Mesh(brace.build(), paint()));
  decks.push({ kind: 'ribbon', points: [[...BOOM.from], [...BOOM.to]], width: BOOM.width + 0.2 });
  const last = MUSHROOMS.at(-1)!.at;
  decks.push({ kind: 'ribbon', points: [[...last], [...BOOM.from]], width: 2 });
  const bridge = new Kit(965); bridge.beam([last[0], last[1] - 0.13, last[2]], [x, y - 0.13, z], 1.8, 0.2, { color: '#8a5a34', kind: 'wood', moss: 0.5 }); group.add(new Mesh(bridge.build(), paint()));
  const first = MUSHROOMS[0]!.at;
  group.add(lettering('Bouncy mushrooms. Up to the high board.\nMind your hat.', [first[0], 1.5, first[2] + 1.6], 3.8, 0.95));
  group.add(lettering('Jump. Spin if you have time. Land flat.', [x, y + 1, z + 0.2], 3.5, 0.7));
  yield;
  let weight = 0, time = 0;
  return { group, decks, lamps: [{ x: x + 1, y: y + 1.3, z, radius: 5, color: [1.4, 0.65, 0.18], phase: 0.55 }],
    bounce(index) { pulses[index] = 1; },
    load(px, py, pz) { weight = Math.abs(px) < 1 && Math.abs(py - y) < 0.6 && pz > z ? Math.min(1, (pz - z) / length) : 0; },
    tick(dt) { time += dt; for (let i = 0; i < 17; i++) pulses[i] = Math.max(0, pulses[i]! - dt * 1.7);
      caps.forEach((c, i) => { c.scale.y = 1 - pulses[i]! * 0.35; c.position.y = MUSHROOMS[i]!.at[1] - 0.04 - pulses[i]! * 0.15; });
      board.rotation.x = weight * 0.018 + pulses[16]! * Math.sin(time * 17) * 0.025;
    },
  };
}
