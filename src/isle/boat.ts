// The boat everyone travels in: one big autumn leaf, curled up at the edges, with a twig for a mast.
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { Lamp } from '../engine/stage.ts';
import { curve, Kit, sag, WOOD } from '../engine/kit.ts';
import { fbm, lerp, noise3, smoothstep as ease } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import { quality } from '../engine/quality.ts';
import type { V3 } from '../engine/sdf.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { rippleTexture } from '../engine/water.ts';
import { lean, v3 } from './tones.ts';
import { Color } from 'three';

export interface LeafBoat {
  /** Sits at the waterline, bow towards +z. */
  group: Group;
  /** `sailing` runs from 0, moored, to 1, full speed. */
  update(dt: number, sailing: number): void;
  /** Where a beaver's feet go, in the boat's own space. */
  seat: [number, number, number];
  /** Follows the lantern. Push it onto the stage's lamps while the boat is on show. */
  lamp: Lamp;
}

const LENGTH = 3.7;

/** A leaf surface: `u` runs stem to tip, `v` edge to edge. Colour fades from rib to rim. */
function leaf(kit: Kit, at: (u: number, v: number) => V3, tones: [rib: V3, body: V3, rim: V3], n: number, m: number): void {
  const P: number[] = [], C: number[] = [], T: number[] = [], I: number[] = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const u = i / n, v = (j / m) * 2 - 1, p = at(u, v), side = Math.abs(v);
    // Side veins run forward and out from the rib, and the leaf puffs up a little between them.
    const between = Math.abs(Math.sin((u * 6.5 - side * 1.3) * Math.PI)), rib = 1 - ease(0.02, 0.11, side), worn = fbm(u * 6, v * 4, 4, 3);
    const k = ease(0.35, 1.0, side + (worn - 0.5) * 0.9 + Math.max(0, u - 0.72) * 0.8), pale = Math.max(rib, 0.85 * (1 - ease(0.05, 0.42, between)) * (1 - side * 0.45));
    P.push(...p); T.push(u * 3, v);
    C.push(...[0, 1, 2].map((q) => lerp(lerp(tones[1][q]!, tones[2][q]!, k) * (0.74 + 0.34 * between), tones[0][q]!, pale * 0.72) * (0.80 + 0.40 * worn)));
    if (i < n && j < m) { const o = i * (m + 1) + j; I.push(o, o + m + 1, o + 1, o + 1, o + m + 1, o + m + 2); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); g.computeVertexNormals();
  kit.tris(P, Array.from(g.getAttribute('normal').array), T, I, { color: '#ffffff', kind: 'leaf' }, C);
}

/** Raised veins, thin enough to catch a line of light. */
function veins(kit: Kit, at: (u: number, v: number) => V3, color: V3, n: number, thick: number): void {
  const look = { color, kind: 'leaf', vary: 0.04 } as const;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const u = 0.10 + (i / n) * 0.74 + (s > 0 ? 0.02 : 0); kit.tube([0.02, 0.3, 0.6, 0.88].map((v) => at(Math.min(0.97, u + v * 0.19), v * s)), (t) => thick * (1 - 0.7 * t), look, 4, false); }
}

export function makeLeafBoat(hue: number): LeafBoat {
  const h = ((hue > 1 ? hue / 360 : hue) % 1 + 1) % 1, body = new Color().setHSL(h, 0.78, 0.36), hexed = `#${body.getHexString()}`;
  const tones: [V3, V3, V3] = [v3(lean(hexed, 0.13, 0.55, 0.9, 1.75)), v3(body), v3(lean(hexed, 0.98, 0.30, 0.95, 0.56))];
  const kit = new Kit(31), group = new Group(), hull = new Group(), rig = new Group(), low = quality.land < 130;
  const wide = (u: number) => 0.98 * Math.pow(Math.sin(Math.pow(u, 0.86) * Math.PI), 0.72) * (1 + 0.075 * Math.sin(u * 21)) + 0.02;
  const surface = (u: number, v: number): V3 => {
    const w = wide(u), side = Math.abs(v), curl = Math.pow(side, 2.1), wave = 0.05 * Math.sin(u * 17 + (v > 0 ? 0 : 2)) * side * side;
    const keel = 0.045 + 0.32 * Math.pow(Math.abs(u - 0.46) * 1.9, 2.3), tip = 0.86 * Math.pow(ease(0.72, 1.06, u), 1.5);
    return [Math.sign(v) * w * Math.sin(side * 1.42) * (1 - 0.13 * ease(0.8, 1, side)), keel + tip + (0.60 + wave) * curl * Math.min(1, w * 1.3), (u - 0.48) * LENGTH - 0.42 * ease(0.86, 1, u) * 0.6];
  };
  leaf(kit, surface, tones, low ? 14 : 30, low ? 8 : 16);
  const rib = (pts: V3[], r0: number, r1: number) => kit.tube(pts, (t) => lerp(r0, r1, t), { color: tones[0], kind: 'leaf', vary: 0.05 }, 5, false);
  veins(kit, surface, tones[0], low ? 4 : 7, 0.020);
  rib(Array.from({ length: 14 }, (_, i) => { const p = surface(0.03 + (i / 13) * 0.93, 0.0001); return [0, p[1] + 0.012, p[2]] as V3; }), 0.045, 0.014);
  // The stem curls up at the back, where a hand would hold it to steer.
  const back = surface(0.02, 0.0001);
  kit.tube(curve([[0, back[1], back[2] + 0.1], [0, back[1] + 0.12, back[2] - 0.32], [0.04, back[1] + 0.52, back[2] - 0.62], [0.1, back[1] + 0.94, back[2] - 0.46], [0.12, back[1] + 1.02, back[2] - 0.18]], 5), (t) => 0.055 - 0.022 * t + (t > 0.94 ? 0.02 : 0), { color: tones[2], kind: 'bark' }, 7);
  // A plank to sit on, wedged across.
  kit.block(0, 0.42, -0.52, 1.28, 0.06, 0.34, { color: WOOD.honey, kind: 'wood' });
  for (const s of [-1, 1]) kit.tube(sag([s * 0.62, 0.42, -0.52], [s * 0.78, 0.58, 0.7], 0.12), 0.014, { color: '#d9bd85', kind: 'cloth' }, 5);
  const wood = new Mesh(kit.build(), paint({ local: true, doubleSided: true, gobo: 0.3 })); wood.castShadow = wood.receiveShadow = true;

  const mast = new Kit(8), top: V3 = [0.03, 2.72, 0.42], bark = { color: '#7a5a43', kind: 'bark' } as const;
  mast.tube(curve([[0, -0.12, 0.34], [0.05, 0.8, 0.36], [-0.03, 1.8, 0.40], top], 5), (t) => 0.062 - 0.026 * t, bark, 7);
  mast.tube(curve([[-0.02, 1.86, 0.40], [0.10, 2.2, 0.72], [0.05, 2.36, 1.10], [0, 2.34, 1.34]], 4), (t) => 0.034 - 0.018 * t, bark, 6);
  mast.tube([[0.03, 2.3, 0.41], [-0.24, 2.62, 0.36], [-0.34, 2.86, 0.38]], (t) => 0.024 - 0.012 * t, bark, 5);
  mast.tube([[0, 2.34, 1.32], [0, 2.14, 1.33]], 0.009, { color: '#d9bd85', kind: 'cloth' }, 4);
  if (low) mast.turned([[0.10, 1.86], [0.16, 1.96], [0.13, 2.08], [0.05, 2.14]], { color: '#ffb347', kind: 'glow', glow: 5 }, 6, 0, 0, 1.33); else mast.lantern(0, 2.12, 1.33, 0.52, 0);
  for (const s of [-1, 1]) mast.tube([[0.02, 2.4, 0.42], [s * 0.74, 0.40, -0.10]], 0.008, { color: '#d9bd85', kind: 'cloth' }, 4);
  const pole = new Mesh(mast.build(), paint({ local: true, gobo: 0.3 })); pole.castShadow = true;
  // The sail is the same leaf's little sister, pinned to the mast and full of whatever wind there is.
  const cloth = new Kit(5), sailTones: [V3, V3, V3] = [tones[0], v3(lean(hexed, 0.11, 0.30, 1, 1.02)), v3(lean(hexed, 0.98, 0.35, 1, 0.72))];
  const teeth = (u: number) => { const s = (u * 13) % 1; return 1 + 0.085 * (s - 0.35) * Math.min(1, (1 - u) * 5); };
  const sheet = (u: number, v: number): V3 => { const w = 0.98 * Math.pow(Math.sin(Math.pow(u, 0.60) * Math.PI), 0.92) * teeth(u) + 0.01; return [v * w + 0.16 * u * u * u, u * 2.35 - 0.10 * Math.abs(v) * (1 - u), (1 - v * v) * 0.34 * Math.sin(u * Math.PI) + 0.12 * noise3(u * 3, v * 2, 1) + 0.18 * u * u]; };
  leaf(cloth, sheet, sailTones, low ? 14 : 52, low ? 6 : 12);
  veins(cloth, sheet, sailTones[0], low ? 4 : 7, 0.022); cloth.tube(Array.from({ length: 12 }, (_, i) => sheet((i / 11) * 0.98, 0)), (t) => 0.034 - 0.022 * t, { color: sailTones[0], kind: 'leaf' }, 5, false);
  const sail = new Mesh(cloth.build(), paint({ local: true, doubleSided: true, gobo: 0.3 })); sail.castShadow = true; sail.position.set(0, 0.42, 0.44);
  rig.add(pole, sail); hull.add(wood, rig); group.add(hull);

  const speed = { value: 0 }, wake = new Mesh(wakeGeometry(), new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, uniforms: { ...U, uRipple: { value: rippleTexture() }, uSpeed: speed }, defines: { LAMPS: quality.lamps },
    vertexShader: 'varying vec3 vW; varying vec2 vQ; void main() { vQ = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${GLSL_WORLD} varying vec3 vW; varying vec2 vQ; uniform sampler2D uRipple; uniform float uSpeed;
      void main() { float back = vQ.y, x = abs(vQ.x), arm = 0.13 + back * 0.74, lace = texture2D(uRipple, vW.xz * 0.24).a * 0.6 + texture2D(uRipple, vW.xz * 0.61 + uTime * 0.03).a * 0.5;
        float edge = exp(-pow((x - arm) * mix(16.0, 7.0, back), 2.0)), inner = (1.0 - smoothstep(0.0, arm, x)) * 0.42, hem = exp(-pow((x - 0.16) * 18.0, 2.0)) * smoothstep(0.16, 0.0, back);
        float a = (edge * smoothstep(0.18, 0.62, lace + 0.12) + inner * smoothstep(0.42, 0.85, lace)) * (1.0 - back) * smoothstep(0.0, 0.06, back) * uSpeed + hem * 0.35 * lace;
        vec3 c = uSunCol * 0.26 + uSkyMid * 0.52 + lampLight(vW, vec3(0.0, 1.0, 0.0)) * 0.6; gl_FragColor = vec4(air(c, vW, cameraPosition), clamp(a, 0.0, 0.85)); }`,
  }));
  wake.position.y = 0.035; wake.renderOrder = 6; wake.name = 'wake'; group.add(wake); group.name = 'leaf boat';

  const lamp: Lamp = { x: 0, y: -999, z: 0, radius: 7, color: [0.85, 0.45, 0.17], phase: 0 }, at = new Vector3();
  let time = h * 40, going = 0;
  return {
    group, seat: [0, 0.10, -0.12], lamp,
    update(dt, sailing) {
      time += dt; going += (sailing - going) * Math.min(1, dt * 2.2); speed.value = going;
      hull.position.y = Math.sin(time * 1.25) * 0.045 + Math.sin(time * 2.1) * 0.015 + going * 0.05;
      hull.rotation.set(Math.sin(time * 1.1 + 1) * 0.022 - going * 0.05, 0, Math.sin(time * 0.9) * 0.045 + Math.sin(time * 1.7) * 0.015);
      sail.scale.z = 0.35 + going * 1.15 + Math.sin(time * 2.6) * 0.10; sail.rotation.y = Math.sin(time * 0.6) * 0.10 * (1 - going);
      group.updateWorldMatrix(true, false); at.set(0, 2.05, 1.33).applyMatrix4(group.matrixWorld); lamp.x = at.x; lamp.y = at.y; lamp.z = at.z;
    },
  };
}

/** A fan of water behind the boat, wider as it goes back. */
function wakeGeometry(): BufferGeometry {
  const P: number[] = [], T: number[] = [], I: number[] = [], n = 8;
  for (let i = 0; i <= n; i++) for (const s of [-1, 0, 1]) { const t = i / n; P.push(s * 5.2, 0, 1.5 - t * 9.5); T.push(s, t); }
  for (let i = 0; i < n; i++) for (const j of [0, 1]) { const o = i * 3 + j; I.push(o, o + 1, o + 3, o + 1, o + 4, o + 3); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(T), 2)); g.setIndex(I);
  return g;
}
