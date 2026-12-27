// What happens when nobody stops it: the square stands ankle deep under water for an hour, and the ducks move in. The pond keeps to itself.
import { BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { Kit } from '../engine/kit.ts';
import { rng, smoothstep } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import { quality, tier } from '../engine/quality.ts';
import type { V3 } from '../engine/sdf.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { rippleTexture } from '../engine/water.ts';
import { creekDistance, groundHeight, PLACES } from '../../shared/plan.ts';
import { inPond } from '../../shared/pond.ts';

const LOW = tier === 'low', LEVEL = 0.17, REACH = 31, RINGS = 8;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0);

/** How deep the square stands under water here. The pond stays behind its rim, and the workshop has a doorstep. */
export function depthAt(x: number, z: number): number {
  const r = Math.hypot(x, z + 1), { workshop: w } = PLACES, c = Math.cos(w.yaw), s = Math.sin(w.yaw), u = (x - w.x) * c - (z - w.z) * s, v = (x - w.x) * s + (z - w.z) * c;
  if (inPond(x, z, 1.1) || r > REACH - 1 || (Math.abs(u) < w.w / 2 + 0.7 && Math.abs(v) < w.d / 2 + 0.7)) return -0.05;
  return Math.min(0.3, LEVEL - Math.max(-0.12, groundHeight(x, z))) - 0.34 * smoothstep(REACH - 8, REACH - 1, r) - 0.12 * smoothstep(2.6, 1.2, creekDistance(x, z));
}

export class Flood {
  readonly group = new Group();
  on = true; rise = 0;
  private readonly sheet: Mesh;
  private readonly ducks: InstancedMesh;
  private readonly boat: Mesh;
  private readonly rings = Array.from({ length: RINGS }, () => new Vector3(0, 0, -99));
  private next = 0;
  private readonly birds: { x: number; z: number; yaw: number; go: number; turn: number; bob: number }[] = [];
  private readonly up = { value: 0 };
  private readonly at = new Vector3(); private readonly one = new Vector3(); private readonly m = new Matrix4(); private readonly q = new Quaternion(); private readonly nod = new Quaternion();

  constructor() {
    const n = LOW ? 44 : 88, g = new PlaneGeometry(REACH * 2, REACH * 2, n, n).rotateX(-Math.PI / 2), p = g.getAttribute('position'), deep = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) deep[i] = depthAt(p.getX(i), p.getZ(i));
    g.setAttribute('aDeep', new BufferAttribute(deep, 1));
    this.sheet = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, defines: { LAMPS: quality.lamps, RINGS }, uniforms: { ...U, uRipple: { value: rippleTexture() }, uUp: this.up, uRings: { value: this.rings } },
      vertexShader: `attribute float aDeep; uniform float uUp; varying vec3 vW; varying float vD; void main() { vD = aDeep - (1.0 - uUp) * 0.3; vW = vec3(position.x, ${LEVEL.toFixed(2)} - (1.0 - uUp) * 0.3, position.z); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
      fragmentShader: `varying vec3 vW; varying float vD; ${GLSL_WORLD} uniform sampler2D uRipple; uniform vec3 uRings[RINGS];
        void main() {
          if (vD < 0.0) discard;
          vec2 p = vW.xz; vec4 a = texture2D(uRipple, p * 0.085 + uTime * vec2(0.012, -0.017)), b = texture2D(uRipple, p * 0.21 - uTime * vec2(0.021, 0.013));
          vec2 slope = (a.xy + b.xy - 1.0) * 0.16; float lace = a.a * 0.55 + b.a * 0.45, wake = 0.0;
          for (int i = 0; i < RINGS; i++) { float t = uTime - uRings[i].z; if (t < 0.0 || t > 2.6) continue; vec2 d = p - uRings[i].xy; float l = length(d), k = (l - t * 1.5) * 5.0, w = exp(-k * k) * (1.0 - t / 2.6); slope += d / max(l, 0.05) * w * 0.55; wake += w; }
          vec3 n = normalize(vec3(slope.x, 1.0, slope.y)), v = normalize(cameraPosition - vW), R = reflect(-v, n); R.y = abs(R.y);
          float f = 0.10 + 0.80 * pow(1.0 - max(dot(n, v), 0.0), 3.4), edge = smoothstep(0.07, 0.0, vD + (lace - 0.5) * 0.05);
          vec3 light = uSunCol * 0.20 + uSkyMid * 0.42, c = mix(vec3(0.09, 0.36, 0.36) * light, skyColor(R), f);
          vec3 h = normalize(v + vec3(0.0, 1.0, 0.0)); c += lampLight(vW, n) * (0.10 + 1.3 * pow(max(dot(n, h), 0.0), 14.0));
          c = mix(c, light * 1.15 + lampLight(vW, vec3(0.0, 1.0, 0.0)) * 0.4, clamp(edge * 0.55 + wake * 0.45 + smoothstep(0.74, 0.9, lace) * 0.35, 0.0, 0.9));
          gl_FragColor = vec4(air(c, vW, cameraPosition), clamp(0.62 + f * 0.4 + edge * 0.2 + wake * 0.3, 0.0, 0.93) * smoothstep(0.0, 0.03, vD));
        }`,
    }));
    this.sheet.frustumCulled = false; this.sheet.renderOrder = 4; this.sheet.name = 'the wet square';
    const many = LOW ? 8 : 14, roll = rng(653);
    this.ducks = new InstancedMesh(duck(), paint({ local: true }, true), many); this.ducks.frustumCulled = false; this.ducks.castShadow = !LOW; this.ducks.name = 'ducks';
    while (this.birds.length < many) { const a = roll() * 6.28, r = 8.5 + (roll() ** 1.5) * 12, x = Math.sin(a) * r, z = Math.cos(a) * r; if (depthAt(x, z) > 0.03) this.birds.push({ x, z, yaw: roll() * 6, go: 0.3, turn: 0, bob: roll() * 6 }); }
    this.boat = new Mesh(boat(), paint({ local: true, doubleSided: true })); this.boat.castShadow = !LOW;
    this.group.add(this.sheet, this.ducks, this.boat);
  }
  ring(x: number, z: number): void { this.rings[this.next++ % RINGS]!.set(x, z, U.uTime.value); }

  tick(dt: number): void {
    this.rise += ((this.on ? 1 : 0) - this.rise) * (1 - Math.exp(-(this.on ? 0.55 : 0.9) * dt)); this.up.value = this.rise;
    const time = U.uTime.value, { m, q } = this, y = LEVEL - (1 - this.rise) * 0.3, player = U.uPlayer.value;
    this.birds.forEach((d, i) => {
      // They mind their own business until somebody splashes past.
      const dx = d.x - player.x, dz = d.z - player.z, near = Math.hypot(dx, dz), scared = near < 2.6 && player.y < 1.2;
      if (scared) { const away = Math.atan2(dx, dz) - d.yaw; d.yaw += Math.atan2(Math.sin(away), Math.cos(away)) * Math.min(1, dt * 7); d.go = 2.7; if (Math.sin(time * 13 + i) > 0.9) this.ring(d.x, d.z); }
      else { d.go += (0.34 + 0.22 * Math.sin(time * 0.3 + i * 2) - d.go) * Math.min(1, dt * 1.4); d.turn += (Math.sin(time * 0.23 + i * 1.7) * 0.55 - d.turn) * dt; d.yaw += d.turn * dt; }
      const sx = Math.sin(d.yaw), sz = Math.cos(d.yaw), x = d.x + sx * d.go * dt, z = d.z + sz * d.go * dt;
      if (depthAt(x + sx * 0.35, z + sz * 0.35) > 0.02 && Math.hypot(x, z) < REACH - 3) { d.x = x; d.z = z; } else d.yaw += (i % 2 ? 2.6 : -2.6) * dt;
      // Now and then one tips over to see what is down there.
      const tip = Math.max(0, Math.sin(time * 0.37 + i * 2.1) - 0.86) * 7;
      q.setFromAxisAngle(Y, d.yaw).multiply(this.nod.setFromAxisAngle(X, scared ? -0.2 : tip * 1.35 + 0.04 * Math.sin(time * 2 + d.bob)));
      m.compose(this.at.set(d.x, y - 0.03 + 0.012 * Math.sin(time * 2.2 + d.bob) - tip * 0.06, d.z), q, this.one.setScalar(1.8 * Math.max(0.001, smoothstep(0.25, 0.8, this.rise)))); this.ducks.setMatrixAt(i, m);
    });
    this.ducks.instanceMatrix.needsUpdate = true;
    const a = time * 0.021;
    let bx = Math.sin(a) * 12.4 - 1, bz = 13.4 + Math.cos(a * 1.7) * 1.6;
    if (depthAt(bx, bz) < 0.03) { bx = -5; bz = 14; }
    this.boat.position.set(bx, y - 0.04 + 0.015 * Math.sin(time * 1.5), bz); this.boat.rotation.set(0.03 * Math.sin(time * 1.1), a * 2 + 1.2, 0.05 * Math.sin(time * 1.4)); this.boat.scale.setScalar(Math.max(0.001, smoothstep(0.4, 0.9, this.rise)));
  }
  dispose(): void { this.group.removeFromParent(); this.sheet.geometry.dispose(); (this.sheet.material as ShaderMaterial).dispose(); this.ducks.geometry.dispose(); this.ducks.dispose(); this.boat.geometry.dispose(); }
}

function duck(): BufferGeometry {
  const k = new Kit(659), coat = (color: string) => ({ color, kind: 'fur' as const, vary: 0 });
  k.rock(0, 0.09, 0, 0.17, 0.13, 0.27, coat('#f4ead2'), LOW ? 6 : 10); k.rock(0, 0.17, -0.25, 0.06, 0.05, 0.12, coat('#e8dcc0'), 5);
  k.tube([[0, 0.12, 0.15], [0, 0.2, 0.2], [0, 0.27, 0.21]], 0.065, coat('#f4ead2'), 7); k.rock(0, 0.31, 0.225, 0.1, 0.092, 0.11, coat('#f7efdb'), LOW ? 5 : 8); k.rock(0, 0.295, 0.345, 0.045, 0.018, 0.07, { color: '#ef8a2c', kind: 'skin', vary: 0 }, 5);
  for (const s of [-1, 1]) { k.rock(s * 0.078, 0.335, 0.28, 0.013, 0.016, 0.013, { color: '#17120f', kind: 'wet', vary: 0 }, 4); k.rock(s * 0.14, 0.12, -0.03, 0.05, 0.075, 0.18, coat('#e2d3b2'), 6); }
  return k.build();
}
/** Somebody's rowing boat, with a candle, and an umbrella for a sail. */
function boat(): BufferGeometry {
  const k = new Kit(661), n = 8;
  const rib = (t: number): V3[] => Array.from({ length: 7 }, (_, i) => { const a = (i / 6 - 0.5) * Math.PI * 0.94, w = 0.5 * Math.sin(Math.min(1, 0.22 + t * 1.1) * Math.PI) ** 0.6, h = 0.34 + 0.18 * (2 * t - 1) ** 2; return [Math.sin(a) * w, h - Math.cos(a) * 0.36, (t - 0.5) * 1.9]; });
  const P: number[] = [], N: number[] = [], T: number[] = [], I: number[] = [];
  for (let j = 0; j <= n; j++) rib(j / n).forEach((q, i) => { P.push(...q); const l = Math.hypot(q[0], q[1] - 0.34) || 1; N.push(q[0] / l, (q[1] - 0.34) / l, 0); T.push(j * 0.4, i * 0.3); if (j && i) { const o = P.length / 3 - 1; I.push(o - 8, o - 7, o - 1, o - 7, o, o - 1); } });
  k.tris(P, N, T, I, { color: '#c4553d', kind: 'wood' });
  for (const i of [0, 6]) k.tube(Array.from({ length: n + 1 }, (_, j) => rib(j / n)[i]!), 0.028, { color: '#f0d9a8', kind: 'wood' }, 5);
  k.block(0, 0.24, -0.25, 0.84, 0.05, 0.2, { color: '#e0b071', kind: 'wood' }, 0.015);
  k.log([0, 0.1, 0.2], [0.05, 1.25, 0.12], 0.024, 0.02, { color: '#6b4630', kind: 'wood' }, 5);
  k.turned([[0.62, 0], [0.5, 0.13], [0.28, 0.24], [0, 0.28]], { color: '#4a63a8', kind: 'cloth' }, 9, 0.05, 1.05, 0.12);
  k.log([0, 0.26, -0.24], [0, 0.42, -0.24], 0.035, 0.03, { color: '#f4ead2', kind: 'skin' }, 6); k.rock(0, 0.47, -0.24, 0.025, 0.055, 0.025, { color: '#ffb347', kind: 'glow', glow: 7 }, 5);
  return k.build();
}
