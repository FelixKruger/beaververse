// The solid things of One Leak Too Many: mouths of hollow logs, stoppers, paper lamps, the plug with its rope, spare logs and the plank with names.
import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three';
import { Kit, sag, WOOD } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { tier } from '../engine/quality.ts';
import type { V3 } from '../engine/sdf.ts';
import { U } from '../engine/uniforms.ts';
import { LAMPS, PLUG, SPARE } from '../../shared/leak.ts';
import type { Place } from '../../shared/leak.ts';
import { groundHeight } from '../../shared/plan.ts';
import { face } from './flop-cards.ts';

const LOW = tier === 'low';

/** The end of a hollow log, chewed open. Water leaves along +z. */
export function mouth(): BufferGeometry {
  const k = new Kit(601), sides = LOW ? 9 : 15;
  k.at(0, 0, 0, 0, () => {
    k.turned([[0.56, -1.2], [0.53, -0.5], [0.485, -0.12], [0.455, 0]], { color: '#7a5238', kind: 'bark', moss: 0.25, vary: 0 }, sides);
    k.turned([[0.455, 0], [0.42, 0.055], [0.36, 0.07], [0.315, 0.03]], { color: '#f0c17f', kind: 'wood', vary: 0 }, sides);
    k.turned([[0.315, 0.03], [0.29, -0.12], [0.27, -0.6], [0, -0.62]], { color: '#1a100b', kind: 'wet', vary: 0 }, sides);
    // Somebody has been at the rim with their teeth.
    if (!LOW) for (let i = 0; i < 11; i++) { const a = i * 0.571; k.at(Math.cos(a) * 0.385, 0.052, Math.sin(a) * 0.385, -a, () => k.block(0, 0, 0, 0.1, 0.05, 0.045, { color: i % 2 ? '#e2a860' : '#ffd79a', kind: 'wood' }, 0.015, 0.004), 0, 0.3); }
  }, Math.PI / 2);
  return k.build();
}
/** A stopper: the thick end of a log with a chewed point. Sits in the hole along +z. */
export function bung(): BufferGeometry {
  const k = new Kit(607), sides = LOW ? 7 : 11;
  k.at(0, 0, 0, 0, () => {
    k.turned([[0.2, -0.4], [0.3, -0.05], [0.325, 0.12], [0.33, 0.42]], { color: '#8b5f3f', kind: 'bark', vary: 0 }, sides);
    k.turned([[0.33, 0.42], [0.25, 0.53], [0.11, 0.6], [0, 0.61]], { color: '#f3c98b', kind: 'wood', vary: 0 }, sides);
  }, Math.PI / 2);
  return k.build();
}
export function lampPaper(): BufferGeometry {
  const k = new Kit(611);
  k.turned([[0.06, 0], [0.2, 0.05], [0.25, 0.2], [0.24, 0.32], [0.15, 0.47], [0.06, 0.5]], { color: '#e9b169', kind: 'cloth', vary: 0 }, LOW ? 7 : 12, 0, -0.25, 0);
  k.turned([[0.075, 0], [0.1, 0.03], [0.05, 0.09], [0, 0.1]], { color: '#4a2f1f', kind: 'wood' }, 7, 0, 0.23, 0);
  return k.build();
}
/** The light of the eight lamps, seen from across the town. */
export function halos(count: number): Mesh {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  // The first forty hang on the rail. The rest sit round the rims of the holes, eight to each, like the hours on a clock.
  const at = new Float32Array(count * 4); LAMPS.forEach((p, i) => at.set([...p, 1.5], i * 4));
  g.setAttribute('aAt', new InstancedBufferAttribute(at, 4).setUsage(DynamicDrawUsage)); g.setAttribute('aOn', new InstancedBufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage)); g.instanceCount = LAMPS.length;
  const m = new Mesh(g, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { ...U },
    vertexShader: `attribute vec4 aAt; attribute float aOn; varying vec2 vQ; varying float vOn; void main() { vQ = position.xy; vOn = aOn * mix(1.0, mix(0.22, 1.0, smoothstep(4.0, 20.0, length(cameraPosition - aAt.xyz))), step(1.0, aAt.w)); vec3 f = normalize(cameraPosition - aAt.xyz), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u = cross(f, r); float far = length(cameraPosition - aAt.xyz); gl_Position = projectionMatrix * viewMatrix * vec4(aAt.xyz + f * 0.2 * aAt.w + (r * position.x + u * position.y) * aAt.w * (1.0 + far * 0.02) * (0.25 + 0.75 * min(aOn, 1.3)), 1.0); }`,
    fragmentShader: `varying vec2 vQ; varying float vOn; void main() { float d = length(vQ); if (d > 1.0 || vOn < 0.02) discard; float core = smoothstep(0.24, 0.05, d), halo = pow(1.0 - d, 2.6); gl_FragColor = vec4((vec3(1.0, 0.55, 0.16) * halo * 0.85 + vec3(1.0, 0.86, 0.55) * core * 1.6) * vOn, 1.0); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 10; m.visible = false; m.name = 'leak lamps';
  return m;
}

/** A plug as big as a beaver, with a band, a ring and a rope that ends just where a paw would look for it. The first child is what comes out. */
export function plugWithRope(): Group {
  const group = new Group(), k = new Kit(619), fine = LOW ? 10 : 20, body = new Group();
  k.at(0, 0, 0, 0, () => {
    k.turned([[0.4, -0.7], [0.58, -0.1], [0.66, 0.16], [0.66, 0.36], [0.6, 0.44], [0, 0.46]], { color: '#c98f50', kind: 'wood', vary: 0.03 }, fine);
    k.turned([[0.675, 0.14], [0.70, 0.16], [0.70, 0.28], [0.675, 0.30]], { color: '#5a4a44', kind: 'brass', vary: 0.02 }, fine);
    for (const r of [0.2, 0.36, 0.5]) k.turned([[r, 0.462], [r + 0.02, 0.468], [r + 0.04, 0.462]], { color: '#8a5a30', kind: 'wood' }, fine);
  }, Math.PI / 2);
  k.tube(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [Math.cos(a) * 0.19, Math.sin(a) * 0.19 - 0.06, 0.54 + 0.05 * Math.sin(a)] as V3; }), 0.035, { color: '#c9a24e', kind: 'brass' }, 6, false);
  k.tube(sag([0, -0.24, 0.6], [0.28, -0.98, 1.15], 0.12, 6), 0.045, { color: '#c4a368', kind: 'cloth' }, 6);
  k.tube(Array.from({ length: 20 }, (_, i) => { const a = i * 0.62, r = 0.33 - i * 0.008; return [0.28 + Math.cos(a) * r - r, -0.98 + i * 0.002, 1.2 + Math.sin(a) * r] as V3; }), 0.042, { color: '#b8965a', kind: 'cloth' }, 5);
  k.rock(0.02, -0.96, 1.46, 0.1, 0.09, 0.1, { color: '#d9ba7c', kind: 'cloth' }, 5);
  const mesh = new Mesh(k.build(), paint({ local: true })); mesh.castShadow = mesh.receiveShadow = true;
  body.add(mesh); group.add(body);
  // What is left in the wall when it is out, and five spare logs beside it for whoever would rather chew.
  const rest = new Kit(623); rest.at(0, 0, 0, 0, () => { rest.turned([[0.78, -0.4], [0.76, -0.02], [0.72, 0.03], [0.66, 0]], { color: '#6b4630', kind: 'bark' }, fine); rest.turned([[0.66, 0], [0.6, -0.4], [0, -0.42]], { color: '#160d09', kind: 'wet' }, fine); }, Math.PI / 2);
  const c = Math.cos(PLUG.yaw), s = Math.sin(PLUG.yaw), dx = SPARE[0] - PLUG.at[0], dz = SPARE[2] - PLUG.at[2];
  rest.at(dx * c - dz * s, SPARE[1] - PLUG.at[1], dx * s + dz * c, 0.9, () => {
    for (const [i, [x, y]] of ([[-0.38, 0.17], [0, 0.17], [0.38, 0.17], [-0.19, 0.49], [0.19, 0.49]] as const).entries()) {
      rest.log([x, y, -0.6], [x + 0.02, y, 0.6], 0.175, 0.165, { color: ['#a9754a', '#8b5f3f', '#c4b9a4', '#b57a42'][i % 4]!, kind: 'bark' }, LOW ? 7 : 10);
      for (const e of [-1, 1]) rest.log([x + (e > 0 ? 0.02 : 0), y, e * 0.57], [x + (e > 0 ? 0.02 : 0), y, e * 0.62], 0.15, 0.12, { color: '#f0c17f', kind: 'wood' }, LOW ? 6 : 9);
    }
  });
  const still = new Mesh(rest.build(), paint()); still.castShadow = still.receiveShadow = true;
  group.add(still);
  group.position.set(...PLUG.at); group.rotation.y = PLUG.yaw; group.name = 'the plug';
  return group;
}

/** The names of whoever held the dam, on a plank beside the hole they left. */
export function plank(p: Place, lines: string[]): Group {
  const group = new Group(), up = p.pitch > 1, side = up ? 1.35 : 1.55, w = 1.72, rows = Math.max(3, lines.length), h = 0.3 + rows * 0.17, wood = new Kit(641 + p.id);
  const x = p.stand[0] + Math.cos(p.yaw) * side - (up ? 0 : Math.sin(p.yaw) * 0.35), z = p.stand[2] - Math.sin(p.yaw) * side - (up ? 0 : Math.cos(p.yaw) * 0.35), y = up || p.stretch === 2 ? p.stand[1] : groundHeight(x, z), high = 0.72 + h / 2;
  for (const s of [-1, 1]) wood.log([s * w * 0.4, -0.2, -0.07], [s * w * 0.4 + 0.02 * s, high + h / 2 + 0.12, -0.07], 0.07, 0.055, { color: WOOD.dark, kind: 'bark', moss: 0.3 }, 7);
  wood.block(0, high, 0, w + 0.1, h + 0.08, 0.09, { color: '#a96f3d', kind: 'wood' }, 0.03, 0.02);
  const { g, mesh, map } = face(w, h, 512), W = g.canvas.width, H = g.canvas.height;
  g.fillStyle = '#5a321d'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < H; i += 5) { g.strokeStyle = i % 3 ? '#3b1e1255' : '#c98a5033'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, i); g.bezierCurveTo(W * 0.3, i + wood.r(-14, 14), W * 0.7, i + wood.r(-14, 14), W, i + 2); g.stroke(); }
  const step = H / (rows + 0.7); g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#1b0906'; g.shadowOffsetY = 2;
  lines.forEach((text, i) => { g.fillStyle = i ? '#fff0c4' : '#ffc466'; g.font = `bold ${Math.round(step * (i ? 0.78 : 0.7))}px Georgia`; g.fillText(text, W / 2, step * (i + 0.85), W * 0.9); });
  map.needsUpdate = true; mesh.position.set(0, high, 0.055);
  const body = new Mesh(wood.build(), paint({ local: true })); body.castShadow = body.receiveShadow = true;
  group.add(body, mesh); group.position.set(x, y, z); group.rotation.set(0, p.yaw - 0.18, 0); group.name = 'the plank';
  return group;
}
