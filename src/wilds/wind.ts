// Rising wind you can see: long pale strands winding upwards, and seeds going up with them. The strands are one draw, the seeds another, for every column together.
import { BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three';
import { quality, tier } from '../engine/quality.ts';
import { rng } from '../engine/noise.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { columnFoot, COLUMNS } from '../../shared/wind.ts';

const STRANDS = tier === 'low' ? 5 : 8, SEEDS = tier === 'low' ? 16 : 46, CUTS = tier === 'low' ? 26 : 48;
const look = (vertexShader: string, fragmentShader: string) => new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { ...U }, defines: { LAMPS: quality.lamps }, vertexShader: `uniform float uTime; ${vertexShader}`, fragmentShader: `${GLSL_WORLD} ${fragmentShader}` });

/** A strand is a thin ribbon round the column. Its place on it, and the light running along it, come from the clock, so it costs the processor nothing. */
function strands(): Mesh {
  const strip = new BufferGeometry(), P: number[] = [], I: number[] = [], g = new InstancedBufferGeometry();
  for (let i = 0; i <= CUTS; i++) { P.push(i / CUTS, -1, 0, i / CUTS, 1, 0); if (i) { const o = i * 2; I.push(o - 2, o - 1, o, o, o - 1, o + 1); } }
  strip.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('position', strip.getAttribute('position')); g.setIndex(I);
  const at = new Float32Array(COLUMNS.length * STRANDS * 4), way = new Float32Array(COLUMNS.length * STRANDS * 4), r = rng(5);
  COLUMNS.forEach((c, i) => { const foot = columnFoot(c); for (let k = 0; k < STRANDS; k++) { const o = (i * STRANDS + k) * 4; at.set([c.x, foot, c.z, c.top + 3 - foot], o); way.set([(k / STRANDS) * 6.283 + r() * 0.5, c.r * (0.42 + 0.55 * r()), 0.7 + 0.6 * r(), r()], o); } });
  g.setAttribute('aAt', new InstancedBufferAttribute(at, 4)); g.setAttribute('aWay', new InstancedBufferAttribute(way, 4));
  const m = new Mesh(g, look(`attribute vec4 aAt, aWay; varying vec3 vW; varying vec3 vQ;
    void main() {
      // A piece of it climbs from the foot to the top, winding as it goes, wider where the wind fans out.
      float run = fract(uTime * 0.085 * aWay.z + aWay.w), len = 0.34, t = run * (1.0 + len) - len + position.x * len, h = clamp(t, 0.0, 1.0);
      float a = aWay.x + h * (5.5 + 2.0 * aWay.w) * 1.4 + uTime * 0.35, rad = aWay.y * (0.62 + 0.38 * sin(h * 3.0) + 0.5 * h * h);
      vec3 p = aAt.xyz + vec3(sin(a) * rad, h * aAt.w, cos(a) * rad);
      vec3 along = normalize(vec3(cos(a) * rad * 0.14, 1.0, -sin(a) * rad * 0.14)), side = normalize(cross(along, normalize(cameraPosition - p)));
      p += side * position.y * (0.035 + 0.06 * sin(position.x * 3.1416)) * (1.0 + length(cameraPosition - p) * 0.016);
      vW = p; vQ = vec3(position.x, position.y, h); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, `varying vec3 vW; varying vec3 vQ;
    void main() {
      float a = sin(vQ.x * 3.1416); a *= a * (1.0 - vQ.y * vQ.y) * smoothstep(0.0, 0.05, vQ.z) * (1.0 - smoothstep(0.86, 1.0, vQ.z));
      vec3 c = mix(uSkyMid, uGlowCol, 0.35) * 0.95 + uSunCol * 0.18 + vec3(0.10, 0.12, 0.13);
      float far = length(vW - cameraPosition); a *= 0.5 * (1.0 - smoothstep(150.0, 260.0, far)) * smoothstep(0.6, 3.0, far);
      if (a < 0.004) discard;
      gl_FragColor = vec4(air(c, vW, cameraPosition), a);
    }`));
  m.frustumCulled = false; m.renderOrder = 6; m.name = 'wind-strands';
  g.instanceCount = COLUMNS.length * STRANDS;
  return m;
}

/** Dandelion seeds: a stalk and a tuft, tumbling upwards. */
function seeds(): Mesh {
  const g = new InstancedBufferGeometry(), n = COLUMNS.length * SEEDS, at = new Float32Array(n * 4), way = new Float32Array(n * 4), r = rng(23);
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  COLUMNS.forEach((c, i) => { const foot = columnFoot(c); for (let k = 0; k < SEEDS; k++) { const o = (i * SEEDS + k) * 4; at.set([c.x, foot, c.z, c.top + 4 - foot], o); way.set([r() * 6.283, c.r * Math.sqrt(r()) * 0.95, 0.6 + 0.8 * r(), r()], o); } });
  g.setAttribute('aAt', new InstancedBufferAttribute(at, 4)); g.setAttribute('aWay', new InstancedBufferAttribute(way, 4));
  const m = new Mesh(g, look(`attribute vec4 aAt, aWay; varying vec3 vW; varying vec2 vQ; varying float vH;
    void main() {
      float h = fract(uTime * 0.12 * aWay.z * (16.0 / aAt.w + 0.35) + aWay.w), a = aWay.x + h * 9.0 + uTime * 0.5, rad = aWay.y * (0.55 + 0.7 * h) + 0.25 * sin(uTime * 1.7 + aWay.x * 5.0);
      vec3 p = aAt.xyz + vec3(sin(a) * rad, h * aAt.w, cos(a) * rad), f = normalize(cameraPosition - p), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u = cross(f, r);
      float turn = sin(uTime * 2.0 + aWay.x * 7.0) * 0.7, s = 0.085 * (1.0 + length(cameraPosition - p) * 0.012); vec2 q = vec2(position.x * cos(turn) - position.y * sin(turn), position.x * sin(turn) + position.y * cos(turn));
      vW = p + (r * q.x + u * q.y) * s; vQ = position.xy; vH = h; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
    }`, `varying vec3 vW; varying vec2 vQ; varying float vH;
    void main() {
      vec2 q = vQ; float up = q.y - 0.1, l = length(vec2(q.x, up * 1.25)), ray = abs(sin(atan(q.x, up) * 5.5));
      float tuft = up > -0.12 ? smoothstep(0.95, 0.5, l) * (0.28 + 0.72 * smoothstep(0.45, 0.95, ray)) : 0.0, stalk = smoothstep(0.09, 0.03, abs(q.x)) * step(q.y, 0.1) * step(-0.85, q.y);
      float a = max(tuft * 0.85, stalk) * smoothstep(0.0, 0.06, vH) * (1.0 - smoothstep(0.88, 1.0, vH)) * (1.0 - smoothstep(110.0, 190.0, length(vW - cameraPosition)));
      if (a < 0.03) discard;
      vec3 c = vec3(0.96, 0.93, 0.84) * (uSkyMid * 0.75 + uSunCol * 0.32 + lampLight(vW, vec3(0.0, 1.0, 0.0))) + 0.03;
      gl_FragColor = vec4(air(c, vW, cameraPosition), a);
    }`));
  m.frustumCulled = false; m.renderOrder = 6; m.name = 'wind-seeds';
  g.instanceCount = n;
  return m;
}

export class Wind {
  readonly group = new Group();
  constructor() { this.group.add(strands(), seeds()); this.group.name = 'wind'; }
  /** Nothing is drawn unless some of it could be seen. */
  tick(eye: { x: number; z: number }): void { this.group.visible = COLUMNS.some((c) => Math.hypot(c.x - eye.x, c.z - eye.z) < 260); }
}
