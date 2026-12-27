// From up here you see who has been building: a small light over everything somebody made. Only the valley in the nest has them.
import { AdditiveBlending, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial } from 'three';
import { U } from '../engine/uniforms.ts';

const MOST = 96;
export class MakersLights {
  readonly mesh: InstancedMesh;
  private readonly at = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  constructor() {
    const g = new PlaneGeometry(1, 1); g.setAttribute('aAt', this.at);
    this.mesh = new InstancedMesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTime: U.uTime, uNight: U.uNight },
      vertexShader: `uniform float uTime; attribute vec4 aAt; varying vec2 q; varying float free;
        void main() {
          q = uv * 2.0 - 1.0; free = step(1.5, aAt.w); float beat = 0.88 + 0.12 * sin(uTime * 1.6 + aAt.x * 0.7);
          vec4 p = viewMatrix * vec4(aAt.xyz + vec3(0.0, 9.0, 0.0), 1.0);
          // A little towards the eye, so that no tree stands in front of it.
          p.xyz *= 1.0 - 55.0 / max(90.0, length(p.xyz)); p.xy += position.xy * 26.0 * beat * step(0.5, aAt.w);
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `uniform float uNight; varying vec2 q; varying float free;
        void main() {
          float r = length(q), core = smoothstep(0.17, 0.08, r), glow = pow(max(0.0, 1.0 - r), 3.6), ring = smoothstep(0.07, 0.0, abs(r - 0.34));
          vec3 warm = vec3(1.0, 0.70, 0.30);
          vec3 c = mix(warm * glow * 0.75 + vec3(1.0, 0.93, 0.76) * core, warm * (glow * 0.25 + ring * 0.8), free);
          gl_FragColor = vec4(c * (0.75 + 0.45 * uNight), 1.0);
        }`,
    }), MOST);
    for (let i = 0; i < MOST; i++) this.mesh.setMatrixAt(i, new Matrix4());
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.visible = false; this.mesh.name = 'makers lights';
  }
  /** Where they are now. A free place is a ring, not a light. */
  set(list: readonly { x: number; y: number; z: number; free: boolean }[]): void {
    for (let i = 0; i < MOST; i++) { const p = list[i]; if (p) this.at.setXYZW(i, p.x, p.y, p.z, p.free ? 2 : 1); else this.at.setXYZW(i, 0, 0, 0, 0); }
    this.at.needsUpdate = true; this.mesh.count = Math.min(MOST, list.length);
  }
}
