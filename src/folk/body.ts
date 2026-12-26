// Six small silhouettes, built in the town's own materials. A body, a head, two feet and one strongly held opinion.
import { Group, Mesh } from 'three';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import type { FolkView } from '../../shared/folk.ts';

export interface FolkBody { group: Group; head: Group; feet: Group[]; tool: Mesh; pose(view: FolkView, time: number, speed: number): void }
const mesh = (k: Kit) => { const m = new Mesh(k.build(), paint({ local: true })); m.castShadow = m.receiveShadow = true; return m; };
export function makeFolk(id: number): FolkBody {
  const group = new Group(), head = new Group(), feet: Group[] = [];
  group.name = `folk-${id}`;
  if(id===3 || id===4)group.scale.setScalar(1.22);
  const body = new Kit(280 + id), face = new Kit(310 + id), prop = new Kit(340 + id);
  const fur = id === 0 ? '#907458' : id === 1 ? '#795640' : id === 2 ? '#4e4c59' : id < 5 ? '#d6af58' : '#ac9970';
  const ball = (k: Kit, x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string) => k.rock(x, y, z, rx, ry, rz, { color, kind: 'fur', vary: 0.05 }, 12);
  const eyes = (y: number, z: number, wide: number) => { for (const side of [-1, 1]) { ball(face, wide * side, y, z, 0.042, 0.055, 0.035, '#161b1c'); ball(face, wide * side + 0.01, y + 0.017, z + 0.025, 0.012, 0.014, 0.01, '#ece3cb'); } };
  if (id === 0) {
    ball(body, 0, 0.48, 0, 0.31, 0.47, 0.28, fur); ball(body, 0, 0.48, 0.21, 0.2, 0.32, 0.08, '#c3af84');
    ball(face, 0, 0.96, 0.08, 0.32, 0.29, 0.3, fur); ball(face, 0, 0.88, 0.35, 0.16, 0.12, 0.16, '#c4a77f');
    for (const s of [-1, 1]) { ball(face, s * 0.26, 1.19, 0.03, 0.16, 0.19, 0.07, fur); ball(face, s * 0.26, 1.19, 0.085, 0.09, 0.12, 0.018, '#b49383'); }
    ball(face, 0, 0.91, 0.49, 0.06, 0.045, 0.055, '#473a36'); eyes(1, 0.337, 0.18);
    body.tube([[0, 0.2, -0.12], [0.15, 0.12, -0.45], [0.42, 0.08, -0.66]], 0.045, { color: fur, kind: 'fur' }, 6);
    prop.log([0.38, 0.08, 0.15], [0.38, 1.9, 0.15], 0.035, 0.025, { color: '#785f44', kind: 'wood' }, 7);
    prop.tube([[0.38, 1.88, 0.15], [0.43, 2.03, 0.15], [0.64, 2.04, 0.15], [0.7, 1.91, 0.15]], 0.022, { color: '#785f44' }, 6);
    prop.lantern(0.7, 1.63, 0.15, 0.18, 0.5, '#ffcc72', 2);
  } else if (id === 1) {
    ball(body, 0, 0.42, -0.08, 0.43, 0.38, 0.5, fur);
    for (let i = 0; i < 20; i++) {
      const a = i * 2.39996, y = 0.38 + (i % 4) * 0.09, x = Math.cos(a) * 0.32, z = Math.sin(a) * 0.32 - 0.16;
      body.log([x, y, z], [x * 1.45, y + 0.28, z * 1.3 - 0.04], 0.065, 0.003, { color: i % 3 ? '#b69768' : '#d5c196', kind: 'fur' }, 5);
    }
    ball(face, 0, 0.48, 0.34, 0.26, 0.23, 0.27, '#b8956e'); ball(face, 0, 0.41, 0.62, 0.065, 0.055, 0.06, '#332c2c'); eyes(0.55, 0.52, 0.16);
    prop.log([-0.6, 0.44, 0.63], [0.6, 0.44, 0.63], 0.16, 0.14, { color: '#a47549', kind: 'bark' }, 12);
    for (const s of [-1, 1]) ball(prop, s * 0.27, 0.49, 0.73, 0.1, 0.08, 0.1, '#b8956e');
  } else if (id === 2) {
    ball(body, 0, 0.35, -0.05, 0.38, 0.34, 0.36, fur); ball(face, 0, 0.68, 0.09, 0.29, 0.25, 0.29, fur);
    ball(face, 0, 0.63, 0.4, 0.16, 0.09, 0.19, '#c18b85'); eyes(0.78, 0.33, 0.14);
    for (const s of [-1, 1]) { ball(body, s * 0.37, 0.34, 0.22, 0.2, 0.09, 0.23, '#bb9487'); for(let j=0;j<3;j++) body.log([s * 0.37 + (j-1)*0.07,0.34,0.38],[s*0.37+(j-1)*0.07,0.31,0.5],0.025,0.008,{color:'#e2cbb0'},5); }
    face.block(0, 0.97, 0.04, 0.44, 0.04, 0.36, { color: '#b29363', kind: 'cloth' });
    prop.log([0.42,0.13,0.3],[0.42,0.92,0.05],0.025,0.02,{color:'#8c6d4a',kind:'wood'},6);
    for(let i=0;i<7;i++)prop.log([0.42,0.3,0.25],[0.42+(i-3)*0.04,0.04,0.35],0.022,0.012,{color:'#b0985a',kind:'leaf'},5);
  } else if (id < 5) {
    ball(body, 0, 0.28, -0.05, 0.25, 0.24, 0.36, fur); ball(face, 0, 0.6, 0.16, 0.22, 0.23, 0.22, fur);
    face.block(0, 0.54, 0.4, 0.24, 0.07, 0.2, { color: '#b5793d', kind: 'skin' }, 0.025, 0);
    eyes(0.65, 0.325, 0.13);
    for (const s of [-1, 1]) ball(body, s * 0.23, 0.29, -0.03, 0.07, 0.15, 0.23, '#c1984e');
    body.log([0,0.3,-0.3],[0,0.44,-0.51],0.11,0.01,{color:fur,kind:'fur'},7);
  } else {
    ball(body, 0, 0.15, 0.1, 0.35, 0.15, 0.63, fur); ball(face, 0, 0.35, 0.5, 0.24, 0.22, 0.25, '#b4a37a');
    for (const s of [-1,1]) { face.log([s*0.12,0.42,0.52],[s*0.2,0.83,0.57],0.028,0.022,{color:'#b4a37a'},6); ball(face,s*0.2,0.84,0.57,0.055,0.065,0.055,'#212726'); }
    ball(body, 0, 0.56, -0.12, 0.46, 0.43, 0.43, '#6c968e');
    body.turned([[0.32,0],[0.35,0.06],[0.11,0.12],[0.08,0.2],[0,0.23]],{color:'#496c69',kind:'stone'},16,0,0.91,-0.12);
    body.tube([[0.35,0.43,-0.12],[0.62,0.48,-0.12],[0.63,0.77,-0.12],[0.38,0.83,-0.12]],0.055,{color:'#6c968e',kind:'stone'},8);
    body.tube([[-0.3,0.44,-0.1],[-0.57,0.61,-0.1],[-0.64,0.87,-0.1]],t=>0.13-t*0.06,{color:'#6c968e',kind:'stone'},9);
  }
  const bodyMesh = mesh(body), headMesh = mesh(face); head.add(headMesh); group.add(bodyMesh, head);
  const tool = mesh(prop); group.add(tool);
  if (id !== 5) for (const s of [-1, 1]) {
    const foot = new Group(), k = new Kit(20 + id); k.rock(0,0.08,0.08,id<3?0.11:0.1,0.08,id<3?0.18:0.15,{color:id<3?'#574438':'#b5793d',kind:'skin'},8);
    foot.add(mesh(k)); foot.position.x = s * (id < 3 ? 0.21 : 0.13); group.add(foot); feet.push(foot);
  }
  return { group, head, feet, tool, pose(f, time, speed) {
    const pace = time * (f.job === 'flee' ? 18 : 9), moving = Math.min(1, speed / 0.8);
    feet.forEach((foot, i) => { foot.position.z = Math.sin(pace + i * Math.PI) * 0.13 * moving; foot.position.y = Math.max(0, Math.cos(pace + i * Math.PI)) * 0.08 * moving; });
    bodyMesh.position.y = Math.abs(Math.sin(pace)) * 0.035 * moving;
    head.rotation.y = Math.max(-0.8, Math.min(0.8, f.look));
    head.rotation.x = f.job === 'nap' && f.doing ? 0.22 : f.job === 'watch' ? -0.25 : Math.sin(time * 1.8 + id) * 0.025;
    tool.visible = id !== 1 || f.held;
    if (id === 0) tool.rotation.z = Math.sin(time * 2) * 0.035;
    if(id===2) { tool.visible=f.job==='sweep';tool.rotation.y=f.doing?Math.sin(time*5)*0.3:0; }
    if(id>=3&&id<5&&f.job==='fish'&&f.doing)head.rotation.x=0.5+Math.sin(time*3)*0.25;
    if (id === 2) { const dig = f.doing && f.job === 'sweep'; group.scale.y = dig ? 0.75 + Math.sin(time * 8) * 0.08 : 1; }
    if (id === 5) bodyMesh.rotation.z = Math.sin(time * 2) * 0.025;
  } };
}
