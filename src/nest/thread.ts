// A thread of red wool, drawn as a ribbon that always faces you and never gets thinner than a pixel and a bit, so that it can be seen from far away.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three';
import { quality } from '../engine/quality.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';

const STEPS = 40;
export class Thread {
  readonly mesh: Mesh;
  readonly a = new Vector3();
  readonly b = new Vector3();
  /** Metres it swings sideways in the wind, half way down. */
  readonly swing = { value: 0 };
  /** 0 slack, 1 as tight as a string. */
  readonly tight = { value: 0 };
  constructor(wide: number, pixels = 1.5, color = '#d4261c') {
    const P: number[] = [], I: number[] = [];
    for (let i = 0; i <= STEPS; i++) P.push(-1, i / STEPS, 0, 1, i / STEPS, 0);
    for (let i = 0; i < STEPS; i++) { const o = i * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setIndex(I);
    this.mesh = new Mesh(g, new ShaderMaterial({
      side: DoubleSide, defines: { LAMPS: quality.lamps },
      uniforms: { ...U, uA: { value: this.a }, uB: { value: this.b }, uWide: { value: wide }, uPixels: { value: pixels }, uRed: { value: new Color(color) }, uSwing: this.swing, uTight: this.tight },
      vertexShader: `${GLSL_WORLD} uniform vec3 uA, uB; uniform float uWide, uPixels, uSwing, uTight; uniform vec2 uRes; varying vec3 vW; varying vec2 vQ;
        void main() {
          float t = position.y; vec3 p = mix(uA, uB, t), way = normalize(uB - uA);
          float loose = sin(t * 3.14159), hum = uTight * sin(t * 18.85) * sin(uTime * 70.0) * 0.4;
          p.xz += (uWind.xy * sin(uTime * 0.7 + t * 2.0) + vec2(sin(uTime * 0.43 + t * 5.0), cos(uTime * 0.37 + t * 4.0)) * 0.5 + hum * uWind.yx) * uSwing * loose;
          vec3 eye = cameraPosition - p; float far = length(eye); vec3 side = normalize(cross(way, eye));
          float px = 2.0 * far / (projectionMatrix[1][1] * uRes.y);
          p += side * position.x * max(uWide, px * uPixels * 0.5);
          vW = p; vQ = vec2(position.x, t * length(uB - uA)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `${GLSL_WORLD} uniform vec3 uRed; uniform float uWide; varying vec3 vW; varying vec2 vQ;
        void main() {
          float twist = 0.5 + 0.5 * sin(vQ.y / max(uWide, 0.0004) * 0.55 + vQ.x * 1.9), round = sqrt(max(0.0, 1.0 - vQ.x * vQ.x));
          vec3 light = uSunCol * 0.22 + uSkyMid * 0.55 + lampLight(vW, vec3(0.0, 1.0, 0.0));
          vec3 c = uRed * (light * (0.55 + 0.45 * round) * (0.8 + 0.35 * twist) + 0.20);
          // Wool that has to be seen: half of the haze is enough.
          gl_FragColor = vec4(mix(c, air(c, vW, cameraPosition), 0.5), 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.name = 'thread';
  }
}
