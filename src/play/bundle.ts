import { BufferAttribute, BufferGeometry, CatmullRomCurve3, DoubleSide, Group, Mesh, MeshLambertMaterial, TubeGeometry, Vector3 } from 'three';
import { tier } from '../engine/quality.ts';
import { buildThing } from '../make/build.ts';
import type { Thing } from '../../shared/thing.ts';
import type { Lamp } from '../engine/stage.ts';

export const ease = (t: number, a: number, b: number) => {
  const k = Math.max(0, Math.min(1, (t-a)/(b-a)));
  return k*k*(3-2*k);
};

// A gathered bag. Each vertical fold slips at a different time, starting at the knot.
// The hem stays planted until the weight of the rest of the bag drags it sideways.
export function bundle(thing: Thing, at: Vector3) {
  const low = tier === 'low', cols = low ? 48 : 112, rows = low ? 24 : 48;
  const group = new Group(), knot = new Group(), view = buildThing(thing, { ghost: true });
  group.position.copy(at);
  view.group.visible = false;
  view.fill(0);
  const h = Math.max(1.16, view.height + .12);
  // A split round bridges the uneven stair stones.
  const block = buildThing({v:1,kind:'thing',name:thing.name,habits:[],parts:[
    {s:'rod',p:[0,-.225,0],z:[1.76,.39,1.61],m:'bark',c:'#613b32'},
    {s:'rod',p:[0,-.043,0],z:[1.68,.086,1.55],m:'wood',c:'#c08251'},
    {s:'ring',p:[0,-.002,0],z:[1.49,.024,1.38],m:'wood',c:'#a86b3a'},
  ]});
  group.add(block.group);
  const cloth = new MeshLambertMaterial({ color: '#4d509d', emissive: '#29204c', vertexColors: true, side: DoubleSide });
  const twine = new MeshLambertMaterial({ color: '#ffd178', emissive: '#6a3718' });
  const geo = new BufferGeometry(), xyz = new BufferAttribute(new Float32Array((cols+1)*(rows+1)*3),3);
  const colors: number[] = [], indices: number[] = [];
  for(let i=0;i<=rows;i++) for(let j=0;j<=cols;j++) {
    const p = i*(cols+1)+j;
    if(i && j) indices.push(p-cols-2,p-1,p,p-cols-2,p,p-cols-1);
    const stripe = i===1 || i===rows-1 || i===rows/4;
    const diamond = Math.abs((j/(cols/8))%1-.5)+Math.abs(i/rows-.16)*4 < .27;
    const weave = .9+.12*((i+j)%2);
    colors.push(...(diamond ? [10,6,1.4] : stripe ? [3,3,1.8] : [weave,weave,weave]));
  }
  geo.setAttribute('position',xyz);
  geo.setAttribute('color',new BufferAttribute(new Float32Array(colors),3));
  geo.setIndex(indices);
  const bag = new Mesh(geo,cloth);
  bag.castShadow = true;
  bag.frustumCulled = false;
  function drape(t: number) {
    for(let j=0;j<=cols;j++) {
      const a = j/cols*Math.PI*2, x = Math.cos(a), z = Math.sin(a);
      const fold = Math.sin(9*a+.6)*.039 + Math.cos(13*a)*.019;
      for(let i=0;i<=rows;i++) {
        const u = i/rows, neck = ease(u,.57,.86), lip = ease(u,.87,1);
        const r = .73+.058*Math.sin(u*6)-neck*.61+lip*.18+fold*(.99+.54*Math.cos(5*u+a));
        const fall = ease(t,.64+.22*(1-u)+.09*x,1.63+.15*x-.18*u);
        const drag = ease(t,.93+.26*(1-u),2.28+.12*x);
        const y = h*u*(1+.015*Math.sin(5*a+u*2))+lip*fold*.58;
        xyz.setXYZ(i*(cols+1)+j,
          r*x*(1-.52*drag)-drag*(1.35+.24*u)+.07*neck,
          .013+y*(1-fall*fall)+fall*(.065+fold+.055*Math.sin(17*u+a)),
          r*z*(.81-.28*drag)+drag*.19+.22*fall*u);
      }
    }
    xyz.needsUpdate = true;
    geo.computeVertexNormals();
  }
  drape(0);
  const cord = (points: number[][], loop=false) => {
    const path = new CatmullRomCurve3(points.map(p=>new Vector3(...p)),loop);
    knot.add(new Mesh(new TubeGeometry(path, low ? 20 : 44,.022,low ? 4 : 7,loop),twine));
  };
  for (const side of [-1,1]) {
    cord([[0,0,.18],[side*.23,.16,.16],[side*.34,.11,.19],[side*.22,.015,.23],[0,0,.18],[side*.12,-.17,.38],[side*.16,-.35,.59]]);
  }
  cord(Array.from({length:16},(_,i)=>[.196*Math.cos(i*Math.PI/8),.016*Math.sin(i*Math.PI/4),.177*Math.sin(i*Math.PI/8)]),true);
  knot.position.set(.07,h*.86,0);
  group.add(bag,knot,view.group);
  const lamp: Lamp = { x:at.x,y:at.y+.84,z:at.z+.58,radius:5.8,color:[1,.5,.16],phase:0 };
  let last = -1;
  return {
    group, view, lamp, h,
    update(t: number, dt: number, beat: number, egg: boolean) {
      const tug = ease(t,.03,.48);
      knot.scale.set(1+1.55*tug,1-.95*tug,1);
      knot.position.x = .07+.65*tug;
      knot.rotation.z = -.85*tug;
      knot.visible = t<.46;
      bag.visible = t<2.48;
      if (t>.5 && bag.visible && (!low || t-last>.03)) {
        drape(t); last=t;
        bag.scale.setScalar(1-ease(t,2.06,2.48));
        bag.position.x = -1.45*(1-bag.scale.x);
      }
      const bright = .19+.56*ease(t,.64,1.62)-.39*ease(t,2.2,3.6);
      lamp.color[0] = bright;
      lamp.color[1] = bright*.55;
      lamp.color[2] = bright*.21;
      if (t<1.1) return;
      view.group.visible = true;
      if(t<3.25) view.fill(ease(t,1.82,3.14));
      view.update(dt,beat);
      if(egg) {
        const roll = Math.pow(Math.max(0,Math.sin(t*2.3)),4);
        view.group.rotation.z = roll*Math.sin(t*6)*.065;
        lamp.color[0] += .17*roll;
      }
    },
    dispose() {
      group.removeFromParent();
      knot.children.forEach(m => (m as Mesh).geometry.dispose());
      block.dispose(); geo.dispose(); cloth.dispose(); twine.dispose(); view.dispose();
    },
  };
}
