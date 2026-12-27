import { BufferAttribute, BufferGeometry, Matrix4, Mesh, MeshDepthMaterial } from 'three';
import type { Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makePaint } from './paint.ts';

/** Draw rigid pieces together while keeping each piece's pose and local paint coordinates. */
export function rigidPaint(root: Object3D, parts: Mesh[], name: string): Mesh {
  const matrices = parts.map(() => new Matrix4());
  const uniforms = { value: matrices };
  const geometries = parts.map((part, i) => {
    const source = part.geometry, geometry = new BufferGeometry();
    geometry.setIndex(source.index);
    for (const [key, attribute] of Object.entries(source.attributes)) geometry.setAttribute(key, attribute);
    const ids = new Uint8Array(source.getAttribute('position').count).fill(i);
    geometry.setAttribute('aPiece', new BufferAttribute(ids, 1));
    return geometry;
  });
  const geometry = mergeGeometries(geometries);
  if (!geometry) throw new Error(`Incompatible paint geometry for ${name}`);
  for (const g of geometries) g.dispose();

  const paint = makePaint({ local: true }), depth = new MeshDepthMaterial();
  const compile = paint.onBeforeCompile;
  const posed = (source: string) => source
    .replace('#include <common>', `#include <common>\nattribute float aPiece;\nuniform mat4 uPieces[${parts.length}];`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed = (piece * vec4(position, 1.0)).xyz;`);
  paint.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    shader.uniforms.uPieces = uniforms;
    shader.vertexShader = posed(shader.vertexShader)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nmat4 piece = uPieces[int(aPiece)];')
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\ntransformedNormal = normalMatrix * (transpose(inverse(mat3(piece))) * objectNormal);')
      .replace('vec3 paintN = objectNormal;', 'vec3 paintN = mat3(piece) * objectNormal;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nif (piece[3].w == 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
  };
  depth.onBeforeCompile = shader => {
    shader.uniforms.uPieces = uniforms;
    shader.vertexShader = posed(shader.vertexShader.replace('#include <begin_vertex>', 'mat4 piece = uPieces[int(aPiece)];\n#include <begin_vertex>'))
      .replace('#include <project_vertex>', '#include <project_vertex>\nif (piece[3].w == 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
  };
  paint.customProgramCacheKey = () => `rigid-paint-${parts.length}`;
  depth.customProgramCacheKey = () => `rigid-depth-${parts.length}`;

  const mesh = new Mesh(geometry, paint), inverse = new Matrix4();
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.customDepthMaterial = depth;
  const pose = () => {
    inverse.copy(root.matrixWorld).invert();
    parts.forEach((part, i) => {
      let shown = true;
      for (let o: Object3D | null = part; o && o !== root; o = o.parent) shown &&= o.visible;
      const matrix = matrices[i]!.multiplyMatrices(inverse, part.matrixWorld);
      matrix.elements[15] = shown ? 1 : 0;
    });
  };
  mesh.onBeforeRender = pose;
  mesh.onBeforeShadow = pose;
  for (const part of parts) part.layers.disableAll();
  root.add(mesh);
  return mesh;
}
