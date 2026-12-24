import { BufferAttribute, BufferGeometry, CanvasTexture, DataUtils, DoubleSide, Mesh, MeshBasicMaterial, SRGBColorSpace, type Group } from 'three';
import { Kit, type Look } from '../engine/kit.ts';
import { valleyMaps } from '../engine/land.ts';
import { finish } from '../engine/slices.ts';

import { GREENS, LOTS, type Lot } from '../../shared/far-places.ts';
import { HOME_WORDS } from '../ui/home-words.ts';
import { blossom } from './roofs.ts';

const bark: Look = { color: '#85462b', kind: 'wood' }, hazel: Look = { color: '#dda357', kind: 'wood' };
const grass: Look = { color: '#7b983c', kind: 'leaf' }, stone: Look = { color: '#bc996e', kind: 'stone' };
const water: Look = { color: '#4ab4bf', kind: 'wet' };
const sides = [-1, 1];

// The fourth channel is the valley's blade height mask. Only mow once per loaded valley.
// The height, walk surface and normals are untouched.
let mown: typeof valleyMaps.uRelief.value;
export function tendGrass() { if (valleyMaps.uRelief.value !== mown) finish(mowing()); }
export function* mowing(): Generator<void> {
  const map = valleyMaps.uRelief.value;
  if (!map || map === mown) return;
  mown = map;
  const { width, data } = map.image;
  const dye = valleyMaps.uDye.value;
  if (!data) return;
  const mow = (x: number, z: number, amount: number, wear=0) => {
    const i = 4 * ((Math.round(z) + 64) * width + Math.round(x) + 384) + 3;
    data[i] = Math.min(data[i], DataUtils.toHalfFloat(amount));
    if (dye?.image.data && wear) dye.image.data[i] = Math.max(dye.image.data[i],wear);
  };
  for (const lot of LOTS) {
    yield;
    const c = Math.cos(lot.yaw), s = Math.sin(lot.yaw);
    // The green is 29 metres from the plot centre. Bend the short trail
    // around its planting and join the common path at the water's edge.
    for (let v=7.6;v<25.5;v+=.45) for (let u=-1.45;u<1.5;u+=.45) {
      const bend = u+.61*Math.sin((v-8)*.36);
      mow(lot.x+bend*c+v*s,lot.z+v*c-bend*s,.022,Math.max(0,201-128*Math.abs(u)));
    }
    for (let x = -13; x <= 13; x++) for (let z = -13; z <= 13; z++) {
      const u = x*c-z*s, v = x*s+z*c;
      if (Math.abs(u) < 1.35 && v > 5 || Math.max(Math.abs(u),Math.abs(v)) < 8.7) mow(lot.x+x, lot.z+z, Math.max(0, Math.max(Math.abs(u),Math.abs(v)) - 7) * .028);
    }
  }
  for (const [x,z] of GREENS) for (let i = -7; i <= 7; i++) for (let j = -6; j <= 6; j++) mow(x+i,z+j,.035);
  if (dye) dye.needsUpdate = true;
  map.needsUpdate = true;
}

export function yard(k: Kit) {
  // Leave a ragged margin of clover around the worn patch.
  let previous = [0,0];
  for (let i=0;i<=53;i++) {
    const a = i*Math.PI*2/53, r = 5.62 + .48*Math.sin(a*3) + .27*Math.sin(a*7) + (i%53 ? k.r(-.32,.32) : 0);
    const x = r*Math.sin(a), z = r*Math.cos(a);
    if (i) k.tris([0,.044,0,previous[0],.018,previous[1],x,.018,z],
      [0,1,0,0,1,0,0,1,0], [0,0,...previous,x,z], [0,1,2], {color:'#ae844c',kind:'stone',moss:.33,vary:0});
    previous = [x,z];
    if (i%3===0 || (z>0 && Math.abs(x)<1.5)) continue;
    k.rock(x,.02,z,.48,.076,.31,grass,5);
    for (let j=0;j<5;j++) {
      const u=x+k.r(-.25,.25), v=z+k.r(-.25,.25), h=k.r(.11,.27);
      k.tube([[u,.04,v],[u+k.r(-.09,.09),h,v]],t=>.036-.032*t,grass,3,false);
      if (j===1) blossom(k,u,h,v,i);
    }
  }
  for (let i = 0; i < 4; i++) k.at(0,0,0,i*Math.PI/2,() => {
    for (let j = -4; j <= 4; j++) {
      const x = j * 1.92;
      k.tube([[x,-.06,7.73],[x+.07,k.r(.64,.89),7.71]], .088, bark, 6);
      if (j === 4 || !i && (j === -1 || !j)) continue;
      for (let q = 0; q < 3; q++) {
        const y = .17 + q * .17, z = q === 1 ? .1 : -.08;
        k.tube([[x,y,7.73+z],[x+.93,y-.045,7.73-z],[x+1.94,y+.025,7.73+z]], .052, q === 1 ? bark : hazel, 4, false);
      }
      if ((j+i)%2) {
        k.rock(x,.16,7.43,.84,.41,.47,grass,5);
        for (let n=0;n<3;n++) blossom(k,x+k.r(-.4,.4),.5,7.27,n);
      }
    }
  });
  for (const s of sides) {
    const x = s * 1.47;
    k.tube([[x,0,7.67],[x,1.24,7.67]],.135,bark,7);
    k.lantern(x,1.42,7.67,.89,0);
    k.at(x,0,7.67,s*.98,()=>{
      for (let j=0;j<5;j++) k.board(-s*(j+.5)*.25,.42,0,.22,.86-j*.053,.1,hazel);
      k.board(-s*.62,.41,.07,1.34,.12,.075,bark);
    });
  }
  // Mailbox with a raised red flag, iron slot and a little shingled lid.
  k.board(2.23,.56,7.65,.19,1.16,.19,bark);
  k.board(2.23,1.22,7.65,.69,.52,.61,{color:'#bc4634',kind:'wood'});
  k.board(2.23,1.28,7.97,.47,.073,.04,{color:'#332437'});
  k.board(2.23,1.51,7.65,.79,.1,.76,hazel);
  k.board(2.59,1.63,7.69,.046,.59,.04,bark);
  k.board(2.7,1.87,7.69,.26,.17,.06,{color:'#f6582d'});
  k.board(-2.99,.99,7.7,2.48,.55,.17,bark);
  for (const z of [7.5,8.35,9.15,10]) k.rock(.1*Math.sin(z*9),.015,z,.83,.055,.47,stone,6);
}

export function green(k: Kit) {
  k.turned([[3.15,-.46],[3.05,.23],[0,.23]], water, 24);
  for (let i=0;i<7;i++) {
    const x=Math.cos(i*.69)*2.02, z=Math.sin(i*.69)*2.05;
    k.rock(x,.239,z,.36,.029,.29,grass,8);
    if (i%2) {
      for (let j=0;j<5;j++) k.rock(x+.09*Math.sin(j*1.26),.293,z+.09*Math.cos(j*1.26),.089,.077,.076,{color:'#fff5de'},5);
      k.rock(x,.35,z,.063,.048,.063,{color:'#ffc134'},5);
    }
  }
  for (let i = 0; i < 30; i++) {
    const a = i * Math.PI / 15;
    k.at(Math.sin(a)*3.1,0,Math.cos(a)*3.1,a,()=>{
      k.rock(0,0,0,.68,k.r(.39,.64),.52,i%3 ? stone : grass,6);
      if (i%5 === 0) for (const s of sides) k.tube([[s*.1,.19,-.33],[s*.25,1.09,-.54]],.044,grass,5);
    });
  }
  k.at(-4.66,0,.17,1.53,()=>{
    for (const x of sides) for (const z of sides) k.board(x,.21,z*.25,.12,.89,.12,bark);
    k.board(0,.62,0,2.55,.14,.81,hazel);
    for (const x of sides) k.board(x,.8,-.33,.11,1.14,.12,bark);
    k.board(0,1.18,-.38,2.53,.43,.13,hazel);
    k.tube([[-2,-.3,0],[-2,2.64,0],[-1.1,2.61,0]],.115,bark,7);
    k.lantern(-1.34,2.23,0,1.63,0);
  });
  for (const x of [3.5,5.7]) k.tube([[x,-.5,0],[x,2.2,0]],.1,bark,7);
  k.board(4.6,1.47,0,2.44,1.32,.17,bark);
  k.board(4.6,2.18,0,2.7,.15,.6,hazel);
  for (let i=0;i<4;i++) for (const s of sides) k.at(3.81+i*.52,k.r(1.35,1.59),s*.098,0,()=>{
    k.board(0,0,0,.43,.68,.02,{color:i%2 ? '#ffdc93' : '#f4e4c8'});
    k.board(0,.26,s*.02,.077,.08,.035,bark);
  },0,k.r(-.12,.12));
}

// A single atlas for all signs. Never put typed names in HTML.
export function signs(parent: Group, list: { lot: Lot; name: string; floor: number; stake: boolean }[]) {
  if (!list.length) return;
  const boards = list.flatMap(b => b.stake ? [{...b,stake:false},b] : [b]);
  const canvas = document.createElement('canvas');
  canvas.width = 384; canvas.height = 80 * boards.length;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffedba'; ctx.textAlign = 'center'; ctx.font = 'bold 43px Candara, sans-serif';
  const geo = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array(boards.length*12),3))
    .setAttribute('uv', new BufferAttribute(new Float32Array(boards.length*8),2));
  geo.setIndex(boards.flatMap((_,i)=>[0,2,1,1,2,3].map(v=>v+4*i)));
  boards.forEach(({lot:l,name,floor,stake},i) => {
    ctx.fillText(name || HOME_WORDS.empty,192,i*80+55,365);
    const c = Math.cos(l.yaw), s = Math.sin(l.yaw);
    // Independent quads, with no strip between neighbouring plots.
    for (const side of sides) {
      const x = (stake ? -1.5 : -2.99) + side * (stake ? 1 : 1.17), z = stake ? 3.64 : 7.8;
      for (let j=0;j<2;j++) {
        const index = i*4+(side+1)/2+j*2;
        geo.attributes.position.setXYZ(index,l.x+x*c+z*s,floor+1.22-j*.46,l.z+z*c-x*s);
        geo.attributes.uv.setXY(index,(side+1)/2,1-(i+j)/boards.length);
      }
    }
  });
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(geo,new MeshBasicMaterial({map,transparent:true,side:DoubleSide,depthWrite:false}));
  mesh.name = 'Gate names';
  parent.add(mesh);
}
