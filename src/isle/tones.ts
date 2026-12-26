// Turns the few colours in an island's file into everything the painter needs.
import { Color } from 'three';
import type { Isle } from '../../shared/isle.ts';
import type { V3 } from '../engine/sdf.ts';

const hsl = { h: 0, s: 0, l: 0 }, tmp = new Color();
/** Slide a colour round the wheel towards `to` by the short way, and change its strength and lightness. */
export function lean(color: string, to: number, by: number, strong = 1, light = 1, lift = 0): Color {
  tmp.set(color).getHSL(hsl);
  const d = ((to - hsl.h + 1.5) % 1) - 0.5;
  return new Color().setHSL((hsl.h + d * by + 1) % 1, Math.min(1, hsl.s * strong), Math.min(0.96, hsl.l * light + lift));
}
export const v3 = (c: Color): V3 => [c.r, c.g, c.b];
const YELLOW = 0.14, BLUE = 0.62;

export interface Tones {
  /** Four tones of whatever grows on the ground. */
  grass: [Color, Color, Color, Color];
  shore: Color; earth: Color; earthDark: Color; rock: Color; rockDark: Color; bed: Color;
  shallow: Color; deep: Color;
  leafDark: Color; leafMid: Color; leafLight: Color;
}

export function tonesOf(isle: Isle): Tones {
  const land = isle.land.color, water = isle.water.color, leaf = isle.trees.color;
  // Greens go gold where the sun is on them. A pink or blue island should stay pink or blue.
  tmp.set(land).getHSL(hsl); const gold = 0.28 + 0.72 * Math.max(0, 1 - Math.abs(hsl.h - 0.2) / 0.22);
  const stone = new Color('#a39c92').lerp(lean(land, BLUE, 0.25, 0.4), 0.28), sky = new Color(isle.sky.tint);
  const pool = lean(water, 0.5, 0.06, 1.05);
  return {
    grass: [lean(land, BLUE, 0.13, 0.82, 0.70), lean(land, YELLOW, 0.06, 1, 1.03), lean(land, YELLOW, 0.34 * gold, 0.95, 1.30, 0.03), lean(land, 0.11, 0.62 * gold, 0.92, 1.24, 0.05)],
    shore: new Color('#c9ad80').lerp(lean(land, YELLOW, 0.5, 0.6, 1.4, 0.08), 0.22).multiply(sky.clone().lerp(new Color('#fff'), 0.6)),
    earth: new Color('#c39a6a').lerp(lean(land, 0.07, 0.7, 0.8, 1.1), 0.22), earthDark: new Color('#8a6243').lerp(lean(land, 0.02, 0.6, 0.8, 0.6), 0.28),
    rock: stone, rockDark: stone.clone().lerp(new Color('#3f4156'), 0.62), bed: lean(water, YELLOW, 0.3, 0.55, 0.95),
    shallow: pool.clone().lerp(new Color('#8ff0dc'), 0.16).multiplyScalar(1.38), deep: lean(water, BLUE, 0.28, 1.15, 0.52).multiplyScalar(0.62),
    leafDark: lean(leaf, BLUE, 0.16, 0.85, 0.52), leafMid: lean(leaf, YELLOW, 0.05, 1, 1), leafLight: lean(leaf, YELLOW, 0.32, 1.02, 1.34, 0.06),
  };
}
