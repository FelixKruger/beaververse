// The bouncing stair and the springboard above the pond.
import { Group, Mesh } from 'three';
import { buildJury } from './flop-cards.ts';
import { timber } from './flop-signs.ts';
import { lines } from '../game/lines.ts';
import { Kit, mixHex } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { rigidPaint } from '../engine/rigid.ts';
import { SEA } from '../engine/water.ts';
import { tier } from '../engine/quality.ts';
import type { Part, Deck } from '../contract.ts';
import { BOOM, TREE, trunkRadius } from '../../shared/plan.ts';
import { MUSHROOMS } from '../../shared/flop.ts';

export type FlopClimb = Part & { jury: ReturnType<typeof buildJury>; bounce(index: number): void; load(x: number, y: number, z: number, diving: boolean): void };
export function* buildFlopSteps(): Generator<void, FlopClimb> {
  const group = new Group(), decks: Deck[] = [], caps: Mesh[] = [], pulses = new Float32Array(17), stems = new Kit(967), material = paint({ local: true }), low = tier === 'low';
  group.name = 'the Big Flop';
  // Carve a fleck and a moss cushion once. The caps themselves still differ at every step.
  const fleck = new Kit(958).rock(0, 0, 0, 1, 0.32, 0.86, { color: '#ffe998', kind: 'glow', glow: 0.42 }, 5).build();
  const moss = new Kit(959).rock(0, 0, 0, 0.49, 0.23, 0.46, { color: '#70923e', kind: 'leaf', moss: 0.71 }, 6).build();
  for (const [i, m] of MUSHROOMS.entries()) {
    const [x, y, z] = m.at, kit = new Kit(930 + i), radius = m.r;
    // A rolled lip and a funnel of gills. All the ridges, spots and flesh follow the same wavy edge.
    const sun = i / 15, sides = low ? 16 : 28, gills = low ? 16 : 32;
    const coral = mixHex('#dd4831', '#ff9c35', sun * 0.65 + kit.r(0, 0.32));
    const glow = 0.33 + sun * 0.61;
    kit.turned([[0, -0.69], [0.29, -0.68], [radius * 0.41, -0.47], [radius * 0.84, -0.32], [radius * 0.96, -0.31]],
      { color: '#ffa04e', kind: 'glow', glow: glow * 0.83 }, sides);
    kit.turned([[radius * 0.9, -0.31], [radius * 0.97, -0.295], [radius, -0.22], [radius * 0.99, -0.15]],
      { color: '#ffae54', kind: 'glow', glow }, sides);
    kit.turned([[radius * 0.995, -0.21], [radius * 1.005, -0.15], [radius * 0.96, -0.05], [radius * 0.77, 0.027], [radius * 0.44, 0.079], [0, 0.094]],
      { color: m.rest ? '#9fb34d' : coral, moss: m.rest ? 0.54 : 0 }, sides);
    for (let j = 0; j < gills; j++) {
      const a = j * Math.PI * 2 / gills;
      kit.at(0, 0, 0, a, () => kit.tube([[0, -0.67, 0.25], [0, -0.49, radius * 0.41], [0.024, -0.355, radius * 0.75], [0, -0.31, radius * 0.94]],
        t => 0.012 + 0.019 * Math.sin(t * Math.PI), { color: '#ffc169', kind: 'glow', glow: glow * kit.r(0.81, 1.14) }, 4, false));
    }
    for (let j = 0; j < (low ? 9 : 16); j++) {
      const a = j * 2.4, d = kit.r(0.34, 0.87), size = kit.r(0.059, 0.15);
      kit.at(Math.sin(a) * d * radius, 0.102 - 0.15 * d * d, Math.cos(a) * d * radius, a,
        () => kit.add(fleck), 0.27 * d, 0, size);
    }
    const geo = kit.build(), p = geo.getAttribute('position');
    for (let j = 0; j < p.count; j++) {
      const a = Math.atan2(p.getX(j), p.getZ(j)), d = Math.hypot(p.getX(j), p.getZ(j)) / radius;
      const ripple = 0.046 * Math.sin(a * 3 + i) + 0.023 * Math.cos(a * 7 - i);
      p.setXYZ(j, p.getX(j) * (1 + ripple), p.getY(j) + ripple * d * 1.2, p.getZ(j) * (0.94 + ripple));
    }
    const cap = new Mesh(geo, material);
    cap.position.set(x, y - 0.085, z); cap.rotation.y = i * 1.82;
    cap.castShadow = cap.receiveShadow = true; caps.push(cap); group.add(cap);
    const anchor = trunkRadius(y - 0.65) * 0.79 / Math.hypot(x - TREE.x, z - TREE.z);
    const ax = TREE.x + (x - TREE.x) * anchor, az = TREE.z + (z - TREE.z) * anchor;
    stems.log([ax, y - 0.85, az], [x, y - 0.54, z], 0.52, 0.23, { color: '#865236', kind: 'bark', moss: 0.72 }, low ? 6 : 9);
    for (const d of [0.23, 0.33, 0.45, 0.77]) stems.at(ax + (x - ax) * d, y - 0.47, az + (z - az) * d, i * d, () => stems.add(moss));
    decks.push({ kind: 'disc', x, y, z, r: radius });
    yield;
  }
  rigidPaint(group, caps, 'mushroom caps');
  const kit = new Kit(963), board = new Group(), [x, y, z] = BOOM.from, length = BOOM.to[2] - z;
  for (const side of [-1, 0, 1]) kit.beam([side * 0.41, 0, 0], [side * 0.41 - x, 0, length], 0.4, 0.14, { color: side ? '#9c6b3e' : '#cfa36c', kind: 'wood' });
  board.position.set(x, y - 0.08, z); board.add(new Mesh(kit.build(), material)); group.add(board);
  const brace = new Kit(964); brace.log([TREE.x, y - 3.2, TREE.z + trunkRadius(y - 3.2) * 0.8], [0.5, y - 0.22, z + 4], 0.28, 0.17, { color: '#6b4c38', kind: 'bark', moss: 0.3 }, 7);
  const oak = { color: '#804e29', kind: 'wood' as const };
  brace.beam([x - 2.68, y - 0.36, z + 1.15], [x - 0.59, y - 0.36, z - 0.79], 0.33, 0.24, oak);
  brace.beam([x - 2.6, y - 0.36, z + 1.08], [x + 1, y - 0.22, z], 0.26, 0.21, oak);
  brace.log([x + 1, y - 0.3, z], [x + 1, y + 1.22, z], 0.1, 0.08, oak);
  brace.lantern(x + 1, y + 1.5, z, 0.7, 0.55);
  stems.add(brace.build());
  decks.push({ kind: 'ribbon', points: [[...BOOM.from], [...BOOM.to]], width: BOOM.width + 0.2 });
  const last = MUSHROOMS.at(-1)!.at;
  decks.push({ kind: 'ribbon', points: [[...last], [...BOOM.from]], width: 2 });
  const bridge = new Kit(965); bridge.beam([last[0], last[1] - 0.13, last[2]], [x, y - 0.13, z], 1.8, 0.2, { color: '#8a5a34', kind: 'wood', moss: 0.5 }); stems.add(bridge.build());
  group.add(timber([14.61, 1.34, -19.39], 0.45, lines.flop.start).group);
  yield;
  group.add(timber([x - 1.66, y + 1, z + 0.2], 0.75, lines.flop.jump).group);
  yield;
  const perch = new Kit(41);
  perch.rock(-1.54, 0.65, -6.23, 0.42, 0.28, 0.39, { color: '#80715b', kind: 'stone', moss: 0.82 });
  stems.add(perch.build());
  group.add(new Mesh(stems.build(), paint()));
  yield;
  const jury = buildJury();
  group.add(jury.group);
  yield;
  let weight = 0, time = 0;
  return { group, decks, jury, lamps: [
    { x: 0.65, y: 2.6, z: -3.74, radius: 9.8, color: [1.35, 0.82, 0.43], phase: 0.55 },
    { x: 3.18, y: 3.96, z: 6.45, radius: 5, color: [1.65, 0.78, 0.25], phase: 0.55 },
    { x: x + 1, y: y + 1.3, z, radius: 5, color: [1.4, 0.65, 0.18], phase: 0.55 }],
    bounce(index) { pulses[index] = 1; },
    load(px, py, pz, diving) {
      SEA.uDive.value.set(px, diving ? py : -1, pz);
      weight = Math.abs(px) < 1 && Math.abs(py - y) < 0.6 && pz > z ? Math.min(1, (pz - z) / length) : 0; },
    tick(dt) {
      time += dt;
      for (let i = 0; i < 17; i++) pulses[i] = Math.max(0, pulses[i]! - dt);
      caps.forEach((c, i) => {
        const t = 1 - pulses[i]!, hit = Math.exp(-5 * t) * pulses[i]!;
        const squash = 0.58 * Math.sin(24 * t) * hit;
        c.scale.set(1 + 0.28 * squash, 1 - squash, 1 + 0.28 * squash);
        c.position.y = MUSHROOMS[i]!.at[1] - 0.085 - 0.57 * squash;
        c.rotation.z = 0.2 * Math.sin(19 * t) * hit;
      });
      board.rotation.x = weight * 0.018 + pulses[16]! * Math.sin(time * 17) * 0.025;
    },
  };
}
