// What makes the bare ground a place: stones, ferns, a jetty with the island's name on it, lights along the path.
import { CanvasTexture, Color, Group, Matrix4, Mesh, Object3D, PlaneGeometry, Quaternion, ShaderMaterial, Vector3 } from 'three';
import type { Isle } from '../../shared/isle.ts';
import type { Deck, Solid } from '../contract.ts';
import { crownGeometry, canopy, sprayGeometry } from '../engine/foliage.ts';
import type { Mass, Spray } from '../engine/foliage.ts';
import { curve, Kit, sag, WOOD } from '../engine/kit.ts';
import { frondGeometry, makeFronds, makeTufts } from '../engine/land.ts';
import type { PlantName, Tuft } from '../engine/land.ts';
import { clamp, fbm, lerp, noise3, rng, smoothstep as ease } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import { quality } from '../engine/quality.ts';
import { limb, meshSdf, smin } from '../engine/sdf.ts';
import type { V3 } from '../engine/sdf.ts';
import type { Lamp } from '../engine/stage.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { landingAt, pathDistance } from './shape.ts';
import type { P2, Planted, Shape } from './shape.ts';
import { lean, v3 } from './tones.ts';
import type { Tones } from './tones.ts';

const low = quality.land < 130;
export const CORD = '#c8a86b';

export interface Props {
  group: Group;
  solids: Solid[]; decks: Deck[]; lamps: Lamp[];
  /** The landward and the watery end of the jetty, and the way inland. */
  spawn: { at: V3; end: V3; yaw: number };
  /** Where the boat waits: place and the way its bow points. */
  berth: { at: V3; yaw: number };
  /** Stones that light air will not hold down. */
  loose: Object3D[];
  unmirrored: Object3D[];
}

/** Boards cost a tenth of blocks, which matters on a phone. */
const plankOf = (kit: Kit, w: number, h: number, d: number, look: Parameters<Kit['block']>[6]) => (low ? kit.board(0, 0, 0, w, h, d, look) : kit.block(0, 0, 0, w, h, d, look, 0.03));
/** A round paper lantern on a cord. */
function glim(kit: Kit, x: number, y: number, z: number, s: number, color: V3, cord: number): void {
  kit.tube([[x, y + cord, z], [x, y + s * 0.5, z]], 0.012, { color: CORD, kind: 'cloth' }, 3, false);
  kit.turned([[s * 0.16, -s * 0.5], [s * 0.42, -s * 0.30], [s * 0.52, 0], [s * 0.42, s * 0.30], [s * 0.16, s * 0.5]].map(([r, h]) => [r!, h!] as [number, number]), { color, kind: 'glow', glow: 3.6, vary: 0.08 }, low ? 6 : 10, x, y, z);
  for (const h of [-0.52, 0.5]) kit.turned([[0.001, h * s - 0.02], [s * 0.2, h * s - 0.02], [s * 0.18, h * s + 0.05], [0.001, h * s + 0.05]], { color: '#4a2f1f', kind: 'wood' }, 6, x, y, z);
}
const mesh = (kit: Kit, name: string) => { const m = new Mesh(kit.build(), paint()); m.castShadow = m.receiveShadow = true; m.name = name; return m; };
const lampAt = (x: number, y: number, z: number, radius = 9, k = 1): Lamp => ({ x, y, z, radius, color: [1.5 * k, 0.78 * k, 0.28 * k], phase: 0 });

/** The name board. Painted with a brush, so every island's is a little different. */
export function nameBoard(name: string): { face: Mesh; write(name: string): void; dispose(): void } {
  const c = document.createElement('canvas'); c.width = 512; c.height = 176;
  const map = new CanvasTexture(c), g = c.getContext('2d')!;
  const face = new Mesh(new PlaneGeometry(1.42, 0.49), new ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { ...U, uText: { value: map } }, defines: { LAMPS: quality.lamps },
    vertexShader: 'varying vec3 vW, vN; varying vec2 vQ; void main() { vQ = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${GLSL_WORLD} varying vec3 vW, vN; varying vec2 vQ; uniform sampler2D uText; void main() { float a = texture2D(uText, vQ).a * (0.80 + 0.28 * texture2D(uDetail, vQ * vec2(2.0, 0.7)).g); if (a < 0.02) discard; vec3 c = vec3(0.92, 0.82, 0.60) * (uSunCol * 0.28 * paintRamp(dot(vN, uSunDir)) + uSkyMid * 0.42 + lampLight(vW, vN)); gl_FragColor = vec4(air(c, vW, cameraPosition), min(a, 1.0)); }`,
  }));
  face.renderOrder = 2;
  const write = (text: string) => {
    g.clearRect(0, 0, 512, 176); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const words = text.split(' '), rows: string[] = [''];
    for (const w of words) { const last = rows.length - 1; if ((rows[last]! + w).length > 15 && rows[last] && rows.length < 3) rows.push(w); else rows[last] = `${rows[last]} ${w}`.trim(); }
    let size = rows.length === 1 ? 74 : rows.length === 2 ? 62 : 48;
    const font = (s: number) => `700 ${s}px Rockwell, "Roboto Slab", Georgia, serif`;
    do { g.font = font(size); size -= 3; } while (size > 18 && Math.max(...rows.map((r) => g.measureText(r).width)) > 460);
    rows.forEach((r, i) => g.fillText(r, 256, 92 + (i - (rows.length - 1) / 2) * size * 1.16));
    map.needsUpdate = true;
  };
  write(name);
  return { face, write, dispose: () => { map.dispose(); face.geometry.dispose(); } };
}

/** Planks, posts, a light, and somewhere to tie a boat. Returns the deck line. */
function jetty(kit: Kit, at: P2, dir: P2, level: number, reach: number, out: Props, board: Mesh): void {
  const [dx, dz] = dir, side: P2 = [-dz, dx], y = level + 0.42, p = (along: number, across: number, up = 0): V3 => [at[0] - dx * along + side[0] * across, y + up, at[1] - dz * along + side[1] * across], yaw = Math.atan2(-dx, -dz);
  for (let i = -1.4; i < reach; i += 0.41) { const q = p(i, (kit.r() - 0.5) * 0.10); kit.at(q[0], q[1] - 0.05 + (kit.r() - 0.5) * 0.02, q[2], yaw + (kit.r() - 0.5) * 0.07, () => plankOf(kit, 1.72 + kit.r() * 0.26, 0.085, 0.35, { color: kit.r() < 0.3 ? WOOD.pale : WOOD.honey, kind: 'wood', moss: 0.16, vary: 0.2 }), 0, (kit.r() - 0.5) * 0.03); }
  for (const s of [-0.72, 0.72]) kit.log(p(-1.2, s, -0.18), p(reach - 0.1, s, -0.18), 0.12, 0.11, { color: WOOD.dark, kind: 'bark', moss: 0.35 }, 7);
  const posts: V3[] = [];
  for (const [a, s, tall] of [[0.4, 1, 0.5], [reach - 0.3, 1, 0.7], [reach - 0.3, -1, 0.75], [reach * 0.5, -1, 0.35]] as const) { const q = p(a, s * 0.96); kit.log([q[0], q[1] - 3.4, q[2]], [q[0] + (kit.r() - 0.5) * 0.10, q[1] + tall, q[2]], 0.15, 0.13, { color: WOOD.dark, kind: 'bark', moss: 0.4 }, 9); for (let k = 0; k < 2; k++) kit.turned([[0.165, k * 0.07], [0.185, 0.03 + k * 0.07], [0.165, 0.06 + k * 0.07]], { color: CORD, kind: 'cloth' }, 9, q[0], q[1] + tall - 0.3, q[2]); posts.push([q[0], q[1] + tall - 0.22, q[2]]); }
  kit.tube(sag(posts[0]!, posts[1]!, 0.32), 0.028, { color: CORD, kind: 'cloth' }, 5);
  // The lamp post carries the name.
  const f = p(0.3, -1.08), top: V3 = [f[0], y + 2.75, f[2]], arm = (k: number, up: number): V3 => [f[0] - dx * k, y + up, f[2] - dz * k];
  kit.log([f[0], y - 3, f[2]], top, 0.14, 0.11, { color: WOOD.oak, kind: 'bark', moss: 0.25 }, 9);
  kit.beam(arm(-0.2, 2.58), arm(1.05, 2.66), 0.11, 0.12, { color: WOOD.oak, kind: 'wood' }); kit.beam(arm(0.02, 2.1), arm(0.6, 2.58), 0.08, 0.08, { color: WOOD.oak, kind: 'wood' });
  const l = arm(0.94, 2.46); kit.lantern(l[0], l[1], l[2], 0.92, 0); out.lamps.push(lampAt(l[0], l[1] - 0.2, l[2], 9.5));
  kit.at(f[0] - dx * 0.16, y + 1.62, f[2] - dz * 0.16, yaw, () => { kit.block(0, 0, 0, 1.62, 0.62, 0.075, { color: WOOD.honey, kind: 'wood', vary: 0.05 }, 0.05, 0.03); for (const s of [-1, 1]) kit.block(s * 0.72, 0, 0.045, 0.05, 0.05, 0.05, { color: '#3d2b20', kind: 'brass' }, 0.02); }, 0, 0.03);
  board.position.set(f[0] - dx * 0.215, y + 1.62, f[2] - dz * 0.215); board.rotation.set(0, yaw, 0.03);
  out.solids.push({ x: f[0], z: f[2], y0: level - 3, y1: y + 2.7, r: 0.2 });
  out.decks.push({ kind: 'ribbon', points: [p(-1.6, 0), p(reach, 0)], width: 1.9 });
  out.spawn = { at: p(0.1, 0.1, 0.05), end: p(reach - 0.8, 0, 0.05), yaw: Math.atan2(dx, dz) };
  const b = p(reach + 1.75, 1.3); out.berth = { at: [b[0], level, b[2]], yaw };
}

function rockArch(shape: Shape, tone: Tones, green: boolean): Mesh {
  const { x, z, span, rise } = shape.arch!, parts = Array.from({ length: 9 }, (_, i) => { const at = (k: number): V3 => { const a = Math.PI * k; return [Math.cos(a) * (span + 0.4 + 0.7 * Math.sin(k * 9)), -1.6 + Math.sin(a) * (rise + 1.6), Math.sin(k * 5) * 0.7]; }, r = (k: number) => lerp(2.3, 1.05, Math.sin(Math.PI * k)) + 0.18 * Math.sin(k * 23); return limb(at(i / 9), at((i + 1) / 9), r(i / 9), r((i + 1) / 9)); });
  const f = (px: number, py: number, pz: number) => { let d = 1e9; for (const p of parts) d = smin(d, p(px, py, pz), 0.9); return d < 1.6 ? d + (fbm(px * 0.42 + 3, py * 0.55, pz * 0.42, 2) - 0.5) * 1.3 + 0.16 * Math.abs(Math.sin(py * 2.1 + px * 0.4)) : d; };
  const g = meshSdf(f, { min: [-span - 4, -3, -3.4], max: [span + 4, rise + 3, 3.6], cell: low ? 0.62 : 0.42, shade: 1.4, color: (_x, y) => { const k = clamp(0.35 + 0.5 * noise3(y * 1.4, _x * 0.2, 3) + y * 0.03); return [0, 1, 2].map((q) => lerp(v3(tone.rockDark)[q]!, v3(tone.rock)[q]!, k)) as V3; }, surf: () => [2, green ? 0.85 : 0.2, 0, 0] });
  const m = new Mesh(g, paint()); m.position.set(x, 0, z); m.castShadow = m.receiveShadow = true; m.name = 'arch';
  return m;
}

/** Everything standing on the land that is not a tree or somebody's own thing. */
export function dressIsle(isle: Isle, shape: Shape, ground: (x: number, z: number) => number, tone: Tones, plants: Planted[], board: Mesh): Props {
  const level = isle.water.level, R = rng(isle.seed + 911), kit = new Kit(isle.seed % 9973 + 3), group = new Group(), S = isle.land.size;
  const out: Props = { group, solids: [], decks: [], lamps: [], spawn: { at: [0, 0, 0], end: [0, 0, 0], yaw: 0 }, berth: { at: [0, 0, 0], yaw: 0 }, loose: [], unmirrored: [] };
  const hsl = { h: 0, s: 0, l: 0 }; new Color(isle.land.color).getHSL(hsl);
  const green = hsl.h > 0.17 && hsl.h < 0.45, moss = green && isle.falls.what !== 'snow' ? 0.72 : 0.12, stone = { color: v3(tone.rock), kind: 'stone', moss, vary: 0.16 } as const;
  const slope = (x: number, z: number) => Math.hypot(ground(x + 0.6, z) - ground(x - 0.6, z), ground(x, z + 0.6) - ground(x, z - 0.6)) / 1.2;
  const tufts: Tuft[] = [], tint = (k = 1): V3 => { const c = tone.grass[Math.floor(R() * 4)]!; return [c.r * 1.75 * k, c.g * 1.75 * k, c.b * 1.75 * k]; };
  const land = shape.chunks.length ? [-shape.chunks[0]!.r * 0.55, shape.chunks[0]!.z + shape.chunks[0]!.r * 0.8] as P2 : landingAt(shape, ground, level), clear = (x: number, z: number, d: number) => pathDistance(shape.paths, x, z) > d && Math.hypot(x - land[0], z - land[1]) > d + 2.2 && !plants.some((t) => Math.hypot(t.x - x, t.z - z) < d + 0.4) && !isle.things.some((t) => Math.hypot(t.at[0] - x, t.at[2] - z) < d + t.size);
  const skirt = (x: number, z: number, r: number, n: number) => { for (let i = 0; i < n; i++) { const a = R() * 6.283, d = r * (0.85 + R() * 0.5), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, y = ground(px, pz); if (y > level + 0.35 && slope(px, pz) < 0.9) { const name: PlantName = R() < 0.6 ? 'arching' : R() < 0.5 ? 'clover' : 'meadow'; tufts.push({ x: px, y, z: pz, plant: name, wide: 0.5 + R() * 0.4, tall: 0.34 + R() * 0.3, tint: tint() }); } } };

  const warm = v3(new Color('#ffb04a').lerp(tone.leafLight, 0.16));

  // Stones: big ones where the ground breaks, small families on the shore, a few old ones inland.
  const budget = low ? [9, 7, 3] : [44, 30, 12], cap = [0, 0, 0];
  for (let i = 0; i < 1400 && cap.some((n, k) => n < budget[k]!); i++) {
    const a = R() * 6.283, d = shape.half * 0.92 * Math.sqrt(R()), x = Math.cos(a) * d, z = Math.sin(a) * d, y = ground(x, z), s = slope(x, z);
    if (y < level - 1.6 || y < -2 || shape.lane(x, z) || shape.pool(x, z) !== null) continue;
    const kind = s > 1.15 ? 0 : y < level + 0.7 ? 1 : 2;
    if (cap[kind]! >= budget[kind]! || !clear(x, z, kind ? 1.6 : 1.1)) continue;
    cap[kind]!++;
    const r = clamp(S / 30, 0.5, 1) * (kind === 0 ? 0.6 + R() * 1.0 : kind === 1 ? 0.35 + R() * R() * 1.3 : 0.6 + R() * 1.1), detail = low ? 4 : r > 0.9 ? 7 : 5;
    // On a cliff they are blocks still half in the wall. Elsewhere they are boulders that rolled to a stop.
    if (kind) kit.rock(x, y + r * 0.14, z, r * (1.15 + R() * 0.55), r * (0.55 + R() * 0.38), r * (0.85 + R() * 0.3), stone, detail);
    else { const gx = ground(x + 0.6, z) - ground(x - 0.6, z), gz = ground(x, z + 0.6) - ground(x, z - 0.6), l = Math.hypot(gx, gz) || 1; kit.rock(x + (gx / l) * r * 0.62, y - r * 0.1, z + (gz / l) * r * 0.62, r * (1.1 + R() * 0.6), r * (0.7 + R() * 0.45), r * (1.0 + R() * 0.3), { ...stone, moss: moss * 0.6 }, detail); }
    if (kind && R() < 0.75) kit.rock(x + r * 1.2, ground(x + r * 1.2, z + 0.3) + r * 0.05, z + 0.3, r * 0.52, r * 0.4, r * 0.46, stone, low ? 3 : 5);
    if (r > 0.55) out.solids.push({ x, z, y0: y - 1, y1: y + r * 0.8, r: r * 0.92 });
    if (kind) skirt(x, z, r * 1.1, low ? 2 : 5);
  }
  for (const [x, z, r, tall] of shape.stacks) {
    const y = Math.max(-3.5, ground(x, z)); let up = y - 0.5;
    for (let k = 0; k < 3; k++) { const h = (tall + 3) * (0.52 - k * 0.09), w = r * (1 - k * 0.26); kit.rock(x + (R() - 0.5) * r * 0.4, up + h * 0.55, z + (R() - 0.5) * r * 0.4, w, h, w * 0.9, { ...stone, moss: k === 2 ? moss : moss * 0.4 }, low ? 6 : 9); up += h * 0.8; }
    out.solids.push({ x, z, y0: -4, y1: tall, r });
  }
  if (shape.arch) { const m = rockArch(shape, tone, green); group.add(m); for (const s of [-1, 1]) out.solids.push({ x: shape.arch.x + s * (shape.arch.span + 0.6), z: shape.arch.z, y0: -4, y1: 4, r: 2.1 }); }

  // Stepping stones and lights along the ways.
  shape.paths.forEach((way, n) => {
    let run = 0, next = 0.6, lamp = 7;
    for (let i = 1; i < way.length; i++) {
      const [ax, az] = way[i - 1]!, [bx, bz] = way[i]!, len = Math.hypot(bx - ax, bz - az);
      for (; next < run + len; next += 0.86 + R() * 0.25) {
        const t = (next - run) / len, wide = (R() - 0.5) * 0.8, nx = -(bz - az) / len, nz = (bx - ax) / len, x = lerp(ax, bx, t) + nx * wide, z = lerp(az, bz, t) + nz * wide, y = ground(x, z);
        if (y > level + 0.4 && slope(x, z) < 0.7 && R() < 0.82) kit.rock(x, y + 0.015, z, 0.30 + R() * 0.16, 0.075, 0.26 + R() * 0.14, { ...stone, moss: moss * 0.35 }, low ? 3 : 4);
        if (next > lamp && out.lamps.length < (low ? 3 : S > 24 ? 6 : 3)) {
          const side = out.lamps.length % 2 ? 1.25 : -1.25, px = lerp(ax, bx, t) + nx * side, pz = lerp(az, bz, t) + nz * side, py = ground(px, pz);
          lamp = next + (n ? 11 : 9);
          if (py < level + 0.5 || Math.abs(py - ground(lerp(ax, bx, t), lerp(az, bz, t))) > 0.9) continue;
          const lx = px - nx * side * 0.42, lz = pz - nz * side * 0.42;
          kit.log([px, py - 0.5, pz], [px + 0.04, py + 1.78, pz], 0.10, 0.075, { color: WOOD.oak, kind: 'bark', moss: 0.3 }, 7); kit.beam([px, py + 1.68, pz], [lx - (px - lx) * 0.2, py + 1.74, lz - (pz - lz) * 0.2], 0.07, 0.075, { color: WOOD.oak, kind: 'wood' }); if (low) glim(kit, lx, py + 1.42, lz, 0.32, warm, 0.2); else kit.lantern(lx, py + 1.6, lz, 0.72, 0); out.lamps.push(lampAt(lx, py + 1.42, lz, 8.5, 0.9)); skirt(px, pz, 0.3, 3);
        }
      }
      run += len;
    }
  });

  if (shape.chunks.length) hang(kit, shape, ground, level, out, board, R, tone); else {
    const dir: P2 = [shape.approach.dir[0], shape.approach.dir[1]]; let reach = 4.2;
    const side: P2 = [-dir[1], dir[0]], wet = (d: number) => Math.max(ground(land[0] - dir[0] * d, land[1] - dir[1] * d), ...[0.4, 3].map((k) => ground(land[0] - dir[0] * (d + k) + side[0] * 1.3, land[1] - dir[1] * (d + k) + side[1] * 1.3)));
    while (reach < 10.5 && wet(reach) > level - 0.45) reach += 0.4;
    jetty(kit, land, dir, level, reach, out, board);
  }

  // The big tree is hung with lights. From far out on the water it is the first thing you see.
  const heart = plants.find((t) => t.heart), kind = isle.trees.kind;
  if (heart && kind !== 'mushroom' && kind !== 'crystal') {
    const base = ground(heart.x, heart.z), n = low ? 3 : S > 22 ? 7 : 3, k = heart.size;
    for (let i = 0; i < n; i++) { const a = i * 2.39996 + 0.9, d = k * (1.5 + 0.9 * ((i * 0.618) % 1)), cord = k * (0.9 + 0.5 * R()), x = heart.x + Math.cos(a) * d, z = heart.z + Math.sin(a) * d; glim(kit, x, Math.max(base, ground(x, z)) + k * (2.05 + 0.8 * R()), z, 0.36 + R() * 0.22, warm, cord); }
    out.lamps.push(lampAt(heart.x, base + k * 2.3, heart.z + 0.8, 7 + k * 4, 0.95));
  }

  // Ferns at the feet of trees, bushes in the lee of things, flowers where they feel like it.
  const ferns: Matrix4[] = [], fernTint: V3[] = [], bushes: Mass[] = [], up = new Vector3(0, 1, 0);
  const bare = isle.trees.kind === 'crystal' || isle.trees.kind === 'mushroom', leafy = { dark: v3(tone.grass[0]).map((c) => c * 0.55) as V3, mid: v3(tone.grass[1]), light: v3(tone.grass[2]), mixed: 0 };
  for (const t of plants) {
    const base = ground(t.x, t.z);
    if (base < level + 0.3) continue;
    for (let i = 0; i < (low ? 1 : 3); i++) { const a = R() * 6.283, d = 0.8 * t.size + R() * 1.6, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d, s = 0.55 + R() * 0.55; if (ground(x, z) > level + 0.35 && slope(x, z) < 0.8 && pathDistance(shape.paths, x, z) > 0.9) { ferns.push(new Matrix4().compose(new Vector3(x, ground(x, z) - 0.03, z), new Quaternion().setFromAxisAngle(up, R() * 6), new Vector3(s, s, s))); fernTint.push(tint(0.85)); } }
    skirt(t.x, t.z, 0.7 * t.size, low ? 2 : 6);
    if (!bare && R() < 0.42 && bushes.length < (low ? 10 : 34)) { const a = R() * 6.283, d = 1.9 * t.size + R(); for (let k = 0; k < 2; k++) { const x = t.x + Math.cos(a + k * 0.5) * (d + k * 0.7), z = t.z + Math.sin(a + k * 0.5) * (d + k * 0.7), r = 0.75 - k * 0.2 + R() * 0.3; if (clear(x, z, 0.8) && ground(x, z) > level + 0.5) bushes.push({ c: [x, ground(x, z) + r * 0.35, z], r, squash: 0.8, ...leafy }); } }
  }
  const drifts: PlantName[] = bare ? ['bluebell', 'heather', 'clover'] : ['daisy', 'foxglove', 'bluebell', 'buttercup', 'heather'];
  for (let i = 0, made = 0; i < 260 && made < (low ? 5 : 15); i++) {
    const a = R() * 6.283, d = S * 1.05 * Math.sqrt(R()), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (ground(x, z) < level + 0.9 || slope(x, z) > 0.6 || !clear(x, z, 0.7)) continue;
    made++;
    const what = drifts[Math.floor(R() * drifts.length)]!, tall = what === 'foxglove' ? 1.0 : 0.46;
    for (let k = 0; k < (low ? 4 : 9); k++) { const b = R() * 6.283, q = Math.sqrt(R()) * 1.7, px = x + Math.cos(b) * q, pz = z + Math.sin(b) * q; if (slope(px, pz) < 0.8 && ground(px, pz) > level + 0.4) tufts.push({ x: px, y: ground(px, pz), z: pz, plant: what, wide: tall * (0.8 + R() * 0.3), tall: tall * (0.8 + R() * 0.5) }); }
  }
  // Reeds stand with their feet wet, wherever the shore is gentle.
  for (let i = 0, made = 0; i < 900 && made < (low ? 14 : 60); i++) {
    const a = R() * 6.283, d = shape.half * 0.95 * Math.sqrt(R()), x = Math.cos(a) * d, z = Math.sin(a) * d, y = ground(x, z), pool = shape.pool(x, z);
    if (shape.lane(x, z) || Math.hypot(x - land[0], z - land[1]) < 5) continue;
    if (pool === null ? y < level - 0.55 || y > level + 0.08 || noise3(x * 0.12, z * 0.12, 4) < 0.5 : R() < 0.8) continue;
    made++;
    for (let k = 0; k < 3; k++) { const px = x + (R() - 0.5) * 0.9, pz = z + (R() - 0.5) * 0.9; tufts.push({ x: px, y: ground(px, pz) - 0.02, z: pz, plant: 'reed', wide: 0.85, tall: 0.9 + R() * 0.7, tint: [1.15, 1.1, 1] }); }
  }
  if (tufts.length) { const m = makeTufts(tufts); out.unmirrored.push(m); group.add(m); }
  if (ferns.length) { const m = makeFronds(frondGeometry([{ plant: 'frond', count: low ? 5 : 8, length: 1.0, width: 0.42, rise: 0.75, steps: low ? 3 : 4 }], isle.seed % 97), ferns, fernTint); out.unmirrored.push(m); group.add(m); }
  if (bushes.length) group.add(canopy(crownGeometry(bushes, { size: 0.5, density: low ? 0.5 : 1.0, detail: low ? 5 : 7, seed: 8, sun: [0.37, 0.28, 0.88] }), 'broad', undefined, 0.05));
  pads(shape, ground, level, R, tone, group);

  // In light air the smaller stones have simply let go of the ground.
  const lift = clamp((0.8 - isle.air.gravity) / 0.6);
  for (let i = 0, made = 0; lift > 0 && i < 300 && made < 3 + lift * (low ? 5 : 12); i++) {
    const a = R() * 6.283, d = S * 0.95 * Math.sqrt(R()), x = Math.cos(a) * d, z = Math.sin(a) * d, y = ground(x, z);
    if (y < level + 0.5 || !clear(x, z, 1)) continue;
    made++;
    const k = new Kit(i + 7), r = 0.16 + R() * R() * 0.75; k.rock(0, 0, 0, r * 1.2, r * 0.8, r, { ...stone, moss: moss * 0.6 }, low ? 4 : 6); for (let j = 0; j < 2; j++) k.rock((R() - 0.5) * r * 3, -r * 1.1 - R() * 0.3, (R() - 0.5) * r * 3, r * 0.22, r * 0.2, r * 0.2, stone, 3);
    const m = mesh(k, 'loose stone'); m.position.set(x, y + 0.7 + r + R() * 2.6 * lift, z); m.userData.home = m.position.y; m.userData.beat = R() * 9; out.loose.push(m); group.add(m);
  }
  group.add(mesh(kit, 'stones and timber'), board);
  return out;
}

/** Lily pads, and here and there a flower that opens to the sky. */
function pads(shape: Shape, ground: (x: number, z: number) => number, level: number, R: () => number, tone: Tones, group: Group): void {
  const kit = new Kit(77), petal = v3(lean(`#${tone.leafLight.getHexString()}`, 0.93, 0.55, 0.9, 1.15, 0.1)), leaf = v3(tone.grass[1]);
  let made = 0;
  for (let i = 0; i < 900 && made < (low ? 9 : 30); i++) {
    const a = R() * 6.283, d = shape.half * 0.9 * Math.sqrt(R()), x = Math.cos(a) * d, z = Math.sin(a) * d, pool = shape.pool(x, z), y = pool ?? level, g = ground(x, z);
    if (y - g < 0.2 || y - g > 2.6 || shape.lane(x, z) || (shape.chunks.length && pool === null) || (pool === null && noise3(x * 0.14 + 7, z * 0.14, 2) < 0.6)) continue;
    made++;
    for (let k = 0; k < 3; k++) {
      const r = 0.17 + R() * 0.24, px = x + (R() - 0.5) * 1.3, pz = z + (R() - 0.5) * 1.3, turn = R() * 6, n = 9, P: number[] = [px, y + 0.035, pz], N: number[] = [0, 1, 0], T: number[] = [0, 0], I: number[] = [];
      if ((pool ?? level) - ground(px, pz) < 0.12) continue;
      for (let j = 0; j <= n; j++) { const b = turn + 0.35 + (j / n) * 5.6; P.push(px + Math.cos(b) * r, y + 0.05 + 0.012 * Math.sin(b * 3), pz + Math.sin(b) * r); N.push(Math.cos(b) * -0.15, 0.98, Math.sin(b) * -0.15); T.push(Math.cos(b), Math.sin(b)); if (j) I.push(0, j + 1, j); }
      kit.tris(P, N, T, I, { color: leaf, kind: 'leaf', vary: 0.25 });
      if (k === 0 && R() < 0.45) for (let j = 0; j < 7; j++) { const b = (j / 7) * 6.283; kit.at(px + Math.cos(b) * 0.055, y + 0.09, pz + Math.sin(b) * 0.055, -b + Math.PI / 2, () => kit.rock(0, 0.03, 0.05, 0.035, 0.022, 0.095, { color: petal, kind: 'skin', vary: 0.08 }, 3), -0.7); }
    }
  }
  if (made) { const m = mesh(kit, 'lily pads'); m.castShadow = false; group.add(m); }
}

/** Floating land needs a way up, ways across, and things that dangle. */
function hang(kit: Kit, shape: Shape, ground: (x: number, z: number) => number, level: number, out: Props, board: Mesh, R: () => number, tone: Tones): void {
  const [main, ...rest] = shape.chunks as [Shape['chunks'][0], ...Shape['chunks']], rope = { color: CORD, kind: 'cloth' } as const, plank = () => ({ color: R() < 0.3 ? WOOD.pale : WOOD.honey, kind: 'wood', moss: 0.2, vary: 0.2 }) as const;
  const a0 = 1.12, a1 = Math.atan2(0.8, -0.55), line: V3[] = [], n = 46, on = (a: number, r: number): P2 => [main.x + Math.cos(a) * r, main.z + Math.sin(a) * r];
  const end = on(a1, main.rim(a1) - 1.3), high = ground(end[0], end[1]) + 0.06;
  for (let i = 0; i <= n; i++) { const t = i / n, a = lerp(a0, a1, t), [x, z] = on(a, main.rim(a) + 2.1 - 3.4 * ease(0.82, 1, t)); line.push([x, lerp(level + 0.42, high, ease(-0.05, 0.97, t)), z]); }
  // A stair of planks slung along the edge of the land, from the boats to the grass.
  line.forEach((p, i) => { const q = line[Math.min(n, i + 1)]!, o = line[Math.max(0, i - 1)]!; kit.at(p[0], p[1] - 0.05, p[2], Math.atan2(q[0] - o[0], q[2] - o[2]), () => plankOf(kit, 1.7, 0.08, 0.36, plank()), 0, (R() - 0.5) * 0.05); });
  for (const s of [-0.86, 0.86]) {
    const rail = line.map((p, i): V3 => { const q = line[Math.min(n, i + 1)]!, o = line[Math.max(0, i - 1)]!, l = Math.hypot(q[0] - o[0], q[2] - o[2]) || 1; return [p[0] + ((q[2] - o[2]) / l) * s, p[1], p[2] - ((q[0] - o[0]) / l) * s]; });
    kit.tube(rail.filter((_, i) => i % 3 === 0).map((p) => [p[0], p[1] + 0.92, p[2]] as V3), 0.026, rope, 5, false); kit.tube(rail.filter((_, i) => i % 3 === 0), 0.03, rope, 5, false);
    rail.forEach((p, i) => { if (i % 5 === 0) kit.tube([[p[0], p[1] - 0.05, p[2]], [p[0], p[1] + 0.92, p[2]]], 0.018, rope, 4, false); });
    rail.forEach((p, i) => { if (i % 10 === 4 && i < 40) { const a = lerp(a0, a1, i / n), [x, z] = on(a, main.rim(a) - 0.5); kit.tube([[p[0], p[1] + 0.9, p[2]], [lerp(p[0], x, 0.6), lerp(p[1], ground(x, z), 0.72) + 0.5, lerp(p[2], z, 0.6)], [x, ground(x, z), z]], 0.022, rope, 4, false); } });
  }
  out.decks.push({ kind: 'ribbon', points: line, width: 1.9 });
  // The dock at its foot rides on the cloud.
  const foot = line[0]!, k = line[2]!, l = Math.hypot(k[0] - foot[0], k[2] - foot[2]), dir: P2 = [(k[0] - foot[0]) / l, (k[2] - foot[2]) / l];
  jetty(kit, [foot[0] - dir[0] * 1.2, foot[2] - dir[1] * 1.2], dir, level, 4.6, out, board);
  // Bridges to whatever is near enough.
  for (const c of rest) {
    const from = [main, ...rest].filter((q) => q !== c && (q === main || rest.indexOf(q) < rest.indexOf(c))).sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - p.r - Math.hypot(q.x - c.x, q.z - c.z) + q.r)[0]!, a = Math.atan2(c.z - from.z, c.x - from.x), p0 = from.rim(a) - 0.7, p1 = c.rim(a + Math.PI) - 0.7, A: P2 = [from.x + Math.cos(a) * p0, from.z + Math.sin(a) * p0], B: P2 = [c.x - Math.cos(a) * p1, c.z - Math.sin(a) * p1], gap = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (gap > 17) continue;
    const span = sag([A[0], ground(A[0], A[1]) + 0.05, A[1]], [B[0], ground(B[0], B[1]) + 0.05, B[1]], gap * 0.06, Math.max(6, Math.round(gap / 0.43)));
    span.forEach((p) => kit.at(p[0], p[1] - 0.05, p[2], -a + Math.PI / 2 + (R() - 0.5) * 0.05, () => plankOf(kit, 1.35, 0.07, 0.33, plank()), 0, (R() - 0.5) * 0.04));
    for (const s of [-0.68, 0.68]) { const ox = -Math.sin(a) * s, oz = Math.cos(a) * s, few = span.filter((_, i) => i % 4 === 0 || i === span.length - 1); kit.tube(few.map((p) => [p[0] + ox, p[1] + 0.8, p[2] + oz] as V3), 0.024, rope, 5, false); for (const p of few) kit.tube([[p[0] + ox, p[1] - 0.05, p[2] + oz], [p[0] + ox, p[1] + 0.8, p[2] + oz]], 0.016, rope, 4, false); for (const p of [span[0]!, span[span.length - 1]!]) kit.log([p[0] + ox, p[1] - 0.7, p[2] + oz], [p[0] + ox, p[1] + 1.0, p[2] + oz], 0.10, 0.085, { color: WOOD.dark, kind: 'bark', moss: 0.4 }, 7); }
    out.decks.push({ kind: 'ribbon', points: span, width: 1.5 });
  }
  // Roots and ivy hanging over every edge.
  const vines: Spray[] = [], leaf = [v3(tone.grass[0]), v3(tone.grass[1]), v3(tone.grass[2])];
  for (const c of shape.chunks) for (let i = 0; i < c.r * (low ? 1.2 : 3); i++) {
    const a = R() * 6.283, r = c.rim(a) + 0.12, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, y = ground(c.x + Math.cos(a) * (r - 0.9), c.z + Math.sin(a) * (r - 0.9)), long = 0.8 + R() * R() * c.r * 0.55;
    if (R() < 0.35) kit.tube(curve([[x - Math.cos(a) * 0.7, y - 0.3, z - Math.sin(a) * 0.7], [x, y - 0.5, z], [x + 0.2, y - long * 0.6, z + 0.1], [x - Math.cos(a) * 0.5, y - long * 1.3, z - Math.sin(a) * 0.5]], 2), (t) => 0.10 * (1 - t) + 0.02, { color: '#6b5140', kind: 'bark', moss: 0.2 }, 5, false);
    for (let d = 0, q = 0; d < long; d += low ? 0.5 : 0.34, q++) { const k = d / long, tone_ = leaf[Math.min(2, Math.floor(k * 2.2 + R() * 0.8))]!; vines.push({ at: [x + Math.cos(a) * 0.12 * Math.sin(q), y - 0.1 - d, z + Math.sin(a) * 0.12 * Math.sin(q)], out: [Math.cos(a) * 0.95, 0.3, Math.sin(a) * 0.95], color: tone_, size: 0.62 - 0.32 * k, spin: R() * 6.283, leaf: 'ivy', shade: 0.75 + 0.25 * R() }); }
  }
  out.group.add(canopy(sprayGeometry(vines), 'ivy', undefined, 0.10));
}

/** A red ribbon round every tree its owner asked to keep. */
export function ribbons(list: { x: number; y: number; z: number; r: number }[]): Mesh | null {
  if (!list.length) return null;
  const kit = new Kit(12), red = { color: '#c4473a', kind: 'cloth', vary: 0.05 } as const;
  for (const t of list) { const r = t.r + 0.035; kit.turned([[r * 0.98, 0], [r * 1.05, 0.05], [r * 1.03, 0.12], [r * 0.97, 0.17]], red, 14, t.x, t.y, t.z); kit.rock(t.x, t.y + 0.09, t.z + r, 0.07, 0.06, 0.05, red, 4); for (const s of [-1, 1]) { kit.tube([[t.x, t.y + 0.09, t.z + r], [t.x + s * 0.14, t.y + 0.20, t.z + r + 0.05], [t.x + s * 0.24, t.y + 0.10, t.z + r + 0.04], [t.x + s * 0.03, t.y + 0.07, t.z + r + 0.03]], 0.022, red, 5); kit.beam([t.x, t.y + 0.07, t.z + r + 0.02], [t.x + s * 0.10, t.y - 0.34, t.z + r + 0.06], 0.075, 0.014, red); } }
  return mesh(kit, 'ribbons');
}

