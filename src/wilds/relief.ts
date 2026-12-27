// One metre per sample. Each hand carves a border as well, so normals meet across tiles.
import { BufferAttribute, BufferGeometry, Color, DataUtils } from 'three';
import { groundHeight } from '../../shared/plan.ts';
import { LOTS } from '../../shared/far-places.ts';
import { bankAt, reserved, wornAt, wildWater, zonesAt, ZONES } from '../../shared/wilds.ts';
import { noise3, smoothstep } from '../../shared/noise.ts';
import { finish } from '../engine/slices.ts';

export const TILE = 128, SIDE = 769;
const colours = [
  ['#859c37','#d7b449'], ['#1c393a','#517c59'], ['#8f3523','#df7c25'], ['#9c7654','#ead399'],
  ['#88aecb','#f8f1e5'], ['#6e9e43','#bfd868'], ['#c89557','#ffe09b'],
].map(([a,b]) => [new Color(a),new Color(b)]);

export function sculptValley(x: number, z: number): BufferGeometry { return finish(carveTile(x, z)); }

export function* carveTile(x0: number, z0: number): Generator<void, BufferGeometry> {
  const n = TILE + 1, stride = n + 2;
  const h = new Float32Array(stride * stride), relief = new Uint16Array(n*n*4), dye = new Uint8Array(n*n*4);
  for (let j = -1; j <= n; j++) {
    yield;
    for (let i = -1; i <= n; i++) h[(j+1)*stride+i+1] = groundHeight(x0+i,z0+j);
  }
  const plots = LOTS.filter(l => l.x > x0 - 12 && l.x < x0 + TILE + 12 && l.z > z0 - 12 && l.z < z0 + TILE + 12);
  const half = DataUtils.toHalfFloat, shade = new Color(), ink = new Color();
  for (let j = 0; j < n; j++) {
    yield;
    for (let i = 0; i < n; i++) {
      const x = x0+i, z = z0+j, k = (j+1)*stride+i+1, o = (j*n+i)*4, y = h[k];
      const dx = h[k-1]-h[k+1], dz = h[k-stride]-h[k+stride], len = Math.hypot(dx,2,dz);
      const w = zonesAt(x,z), way = wornAt(x,z);
      const patch = noise3(x*.038,z*.038,1.4)*.55 + noise3(x*.12,z*.12,4.4)*.45;
      const hollow = Math.max(-.3,Math.min(.3,(4*y-h[k-1]-h[k+1]-h[k-stride]-h[k+stride])*.4));
      const brush = smoothstep(.23,.77,patch+hollow);
      shade.setRGB(0,0,0);
      for (let a = 0; a < ZONES.length; a++) {
        const [dark,light] = colours[a];
        shade.add(ink.copy(dark).lerp(light,brush).multiplyScalar(w[ZONES[a].id]));
      }
      const bank = bankAt(x,z);
      const grass = w.longgrass + .7*w.sogwood + .3*w.redleaf + .6*w.windysteps + .14*w.drop;
      const lawn = plots.reduce((n, l) => Math.min(n, smoothstep(4, 11, Math.hypot(x - l.x, z - l.z))), 1);
      const grow = z > 38 && z < 650 && wildWater(x,z,y) === null && bank > .5 ?
        (reserved(x,z,.6) ? .18*(1-w.whitetooth) : grass) * smoothstep(.72,.94,2/len) * (1-smoothstep(.02,.53,way)) * (.63+.45*brush) * (.18 + .82 * lawn) : 0;
      relief[o] = half(y); relief[o+1] = half(dx/len); relief[o+2] = half(dz/len); relief[o+3] = half(grow);
      if (bank < 2) shade.lerp(ink.set('#876341'), (1-smoothstep(0,2,bank))*.68);
      shade.multiplyScalar(.94+hollow*.72);
      dye[o] = Math.min(255,255*shade.r); dye[o+1] = Math.min(255,255*shade.g); dye[o+2] = Math.min(255,255*shade.b); dye[o+3] = 255*way;
    }
  }
  return new BufferGeometry().setAttribute('relief',new BufferAttribute(relief,4)).setAttribute('dye',new BufferAttribute(dye,4));
}
