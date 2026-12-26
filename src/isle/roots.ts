// Batched stones and planted cards keep their original seat, then follow the changed earth by the same difference.
import { BufferAttribute, InstancedMesh, Matrix4, Mesh } from 'three';
import type { Object3D } from 'three';
import type { Props } from './props.ts';
import type { EarthField } from '../../shared/earth.ts';

export function rooted(props: Props, earth: EarthField): () => void {
  const moves: (() => void)[] = [], matrix = new Matrix4();
  const difference = (x: number, z: number) => earth.difference(x, z);
  props.group.traverse((o: Object3D) => {
    if (!(o instanceof Mesh) || o.name === 'lily pads' || o.name === 'loose stone') return;
    if (o instanceof InstancedMesh) {
      const rest = o.instanceMatrix.array.slice();
      moves.push(() => { for (let i = 0; i < o.count; i++) { matrix.fromArray(rest, i * 16); const a = matrix.elements; a[13] = a[13]! + difference(a[12]!, a[14]!); o.setMatrixAt(i, matrix); } o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); });
    } else {
      const attr = o.geometry.getAttribute(o.name === 'tufts' ? 'aSeat' : 'position') as BufferAttribute | undefined;
      if (!attr || !['tufts', 'stones and timber'].includes(o.name)) return;
      const ys = Float32Array.from({ length: attr.count }, (_, i) => attr.getY(i));
      moves.push(() => { for (let i = 0; i < attr.count; i++) attr.setY(i, ys[i]! + difference(attr.getX(i), attr.getZ(i))); attr.needsUpdate = true; if (o.name !== 'tufts') { o.geometry.computeVertexNormals(); o.geometry.computeBoundingSphere(); } });
    }
  });
  const solids = props.solids.map(s => ({ s, y0: s.y0, y1: s.y1 }));
  const lamps = props.lamps.map(l => ({ l, y: l.y }));
  return () => {
    for (const move of moves) move(); for (const { s, y0, y1 } of solids) { const d = difference(s.x, s.z); s.y0 = y0 + d; s.y1 = y1 + d; }
    for (const { l, y } of lamps) l.y = y + difference(l.x, l.z);
  };
}
