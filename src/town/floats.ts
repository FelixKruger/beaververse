// A paper lantern on the pond for each thing the whole town has finished together. They ride every wave that goes by.
import { Group, Mesh } from 'three';
import type { Part } from '../contract.ts';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { POND } from '../../shared/pond.ts';

/** More would hide the water. The sign and the panel keep the true number. */
const SHOWN = 12, WIDE = 0.3;
interface Float { mesh: Mesh; angle: number; out: number; size: number; lit: boolean }

export function buildFloats(surface: (x: number, z: number) => number | null): Part & { set(count: number): void } {
  const group = new Group(), floats: Float[] = [], look = paint({ local: true });
  const make = (i: number): Float => {
    const k = new Kit(700 + i);
    // A leaf to float on, a paper drum folded by paws, and the light inside it. Each paper is its own warm colour.
    const paper = ['#ffb04e', '#ffc873', '#ff9558', '#ffd694'][i % 4]!, tall = 0.34 + (i % 3) * 0.05, rim = { color: '#6d472a', kind: 'wood' as const };
    k.rock(0, 0, 0, 0.33, 0.045, 0.29, { color: '#5f7d3c', kind: 'leaf' }, 9);
    k.rock(0.27, 0.03, 0.05, 0.1, 0.03, 0.06, { color: '#74934a', kind: 'leaf' }, 6);
    k.turned([[0.15, 0], [0.205, tall * 0.35], [0.2, tall * 0.7], [0.145, tall]], { color: paper, kind: 'glow', glow: 2.1, phase: 0.35 + (i % 5) * 0.05, vary: 0.08 }, 10, 0, 0.05, 0);
    k.turned([[0.165, 0], [0.165, 0.03], [0.14, 0.03]], rim, 10, 0, 0.035, 0); k.turned([[0.13, 0], [0.16, 0.008], [0.155, 0.032], [0.125, 0.03]], rim, 10, 0, 0.045 + tall, 0);
    const mesh = new Mesh(k.build(), look);
    mesh.scale.setScalar(0.001);
    group.add(mesh);
    // A golden turn apart, off the line between the stumps where people fly.
    return { mesh, angle: 0.9 + i * 2.39996, out: 0.5 + (i % 3) * 0.1, size: 0, lit: true };
  };
  return {
    group, unmirrored: [],
    set(count) { while (floats.length < Math.min(SHOWN, count)) floats.push(make(floats.length)); floats.forEach((f, i) => { f.lit = i < count; }); },
    tick(dt, t) {
      for (const [i, f] of floats.entries()) {
        f.size += ((f.lit ? 1 : 0) - f.size) * Math.min(1, dt * 1.6); f.angle += dt * (i % 2 ? 0.011 : 0.014);
        const x = Math.sin(f.angle) * POND.b * f.out, z = Math.cos(f.angle) * POND.a * f.out * 0.86, y = surface(x, z) ?? POND.water;
        f.mesh.position.set(x, y + 0.02, z); f.mesh.scale.setScalar(Math.max(0.001, f.size));
        // The slope of the water under it is what makes it ride instead of hover.
        f.mesh.rotation.set(Math.atan(((surface(x, z + WIDE) ?? y) - (surface(x, z - WIDE) ?? y)) / (2 * WIDE)) * -0.8, f.angle * 0.7 + i, Math.atan(((surface(x + WIDE, z) ?? y) - (surface(x - WIDE, z) ?? y)) / (2 * WIDE)) * 0.8 + Math.sin(t * 0.9 + i) * 0.02);
      }
    },
  };
}
