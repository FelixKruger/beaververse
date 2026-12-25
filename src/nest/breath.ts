// What a breath from the nest takes along: every loose leaf in the valley. Seen from above it is confetti, from below it is weather.
import { DoubleSide, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial } from 'three';
import { quality, tier } from '../engine/quality.ts';
import { rng } from '../engine/noise.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';

export function breathLeaves(): InstancedMesh {
  const count = tier === 'low' ? 220 : 620, rand = rng(515), g = new PlaneGeometry(1, 1), luck = new Float32Array(count * 4).map(() => rand());
  g.setAttribute('aLuck', new InstancedBufferAttribute(luck, 4));
  const mat = new ShaderMaterial({
    uniforms: { ...U }, defines: { LAMPS: quality.lamps }, side: DoubleSide,
    vertexShader: `${GLSL_WORLD}
      attribute vec4 aLuck; varying vec2 st; varying vec3 vW, dye;
      void main() {
        // Behind the front of the breath, some close to it and some far, each on its own wavy way.
        float l = uGust.w - 6.0 - 190.0 * aLuck.y * aLuck.y, a = uGust.z + (aLuck.x - 0.5) * 1.05 + 0.05 * sin(l * 0.02 + aLuck.w * 40.0);
        vec3 c = vec3(uGust.x + sin(a) * l, 18.0 + 74.0 * aLuck.z + 13.0 * sin(l * 0.031 + aLuck.w * 60.0), uGust.y + cos(a) * l);
        float far = distance(cameraPosition, c), there = step(0.0, uGust.w) * smoothstep(120.0, 230.0, l) * (1.0 - smoothstep(640.0, 860.0, l));
        float size = mix(0.5, 9.0, smoothstep(50.0, 420.0, far)) * (0.6 + 0.8 * aLuck.w) * there;
        float s = uTime * (3.0 + 5.0 * aLuck.w) + aLuck.x * 40.0, t = uTime * (2.0 + 4.0 * aLuck.z) + aLuck.y * 30.0;
        vec3 x = vec3(cos(s), 0.3 * sin(t), sin(s)), y = normalize(vec3(-sin(s) * sin(t), cos(t), cos(s) * sin(t)));
        st = uv; vW = c + (x * position.x + y * position.y) * size;
        dye = aLuck.x < 0.34 ? vec3(0.86, 0.20, 0.05) : aLuck.x < 0.62 ? vec3(0.98, 0.60, 0.08) : aLuck.x < 0.84 ? vec3(0.62, 0.72, 0.16) : vec3(0.93, 0.88, 0.62);
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: `${GLSL_WORLD} varying vec2 st; varying vec3 vW, dye;
      void main() {
        vec2 q = st * 2.0 - 1.0; q.x *= 1.0 + 0.55 * q.y;
        if (abs(q.x) > 0.62 * (1.0 - q.y * q.y)) discard;
        vec3 c = dye * (gl_FrontFacing ? 1.0 : 1.35) * (0.8 + 0.35 * abs(q.x)) * (uSkyMid * 0.62 + uSunCol * 0.46);
        gl_FragColor = vec4(air(c, vW, cameraPosition), 1.0);
      }`,
  });
  const mesh = new InstancedMesh(g, mat, count), one = new Matrix4();
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, one);
  mesh.frustumCulled = false; mesh.name = 'breath'; mesh.visible = false;
  return mesh;
}
