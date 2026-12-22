// The judges' props. Paint the three faces once per result, reuse the same slips all night.
import { BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { rng } from '../engine/noise.ts';

// Cut out the same outline we paint, so mist behind a card can't wash the ink away.
// Both the torn paper and leaf are star-shaped about their middle.
function cut(w: number, h: number, rim: number[][]) {
  const points = [0, 0, 0], uv = [0.5, 0.5], index: number[] = [];
  for (const [i, point] of rim.entries()) {
    const u = point[0]! / 512, v = 1 - point[1]! / 360;
    points.push(w * (u - 0.5), h * (v - 0.5), 0); uv.push(u, v);
    index.push(0, (i + 1) % rim.length + 1, i + 1);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(index);
  return geo;
}

export function face(w: number, h: number, pixels = 512, rim?: number[][]) {
  const c = document.createElement('canvas');
  c.width = pixels; c.height = Math.round(pixels * h / w);
  const g = c.getContext('2d')!, map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
  const mesh = new Mesh(rim ? cut(w, h, rim) : new PlaneGeometry(w, h), new MeshBasicMaterial({ map }));
  return { g, mesh, map };
}

function score(i: number) {
  const [w, h] = ([[0.77, 0.62], [1.06, 0.61], [0.86, 0.78]] as const)[i]!;
  const leaf = i === 2, wood = i === 1;
  const rim = leaf ? [[195,352],[136,314],[63,266],[25,214],[12,147],[25,91],[59,53],[110,28],[182,19],[242,28],
    [302,12],[369,15],[428,37],[476,81],[494,130],[482,202],[442,255],[380,286],[278,310]]
    : [[0,10],[365,2],[376,15],[382,2],[506,8],[512,343],[450,357],[5,350]];
  const { g, mesh, map } = face(w, h, 512, rim), group = new Group();
  const H = g.canvas.height;
  // Someone on the far bank should be able to read the back, too.
  const back = mesh.clone();
  back.rotation.y = Math.PI; back.position.z = wood ? -0.17 : -0.004;
  group.add(mesh, back);
  if (wood) {
    const k = new Kit(42);
    k.block(0, 0, -0.083, 1.13, 0.67, 0.15, { color: '#955023', kind: 'bark' }, 0.055, 0.025);
    for (const s of [-1, 1]) {
      k.log([s * 0.3, -0.52, -0.095], [s * 0.3, -0.16, -0.095], 0.036, 0.04, { color: '#cc9044', kind: 'wood' });
      k.rock(s * 0.465, 0, 0.001, 0.026, 0.027, 0.01, { color: '#966128', kind: 'brass' });
    }
    group.add(new Mesh(k.build(), paint({ local: true })));
  }
  function write(text: string): void {
    const rand = rng(929);
    g.clearRect(0, 0, 512, H);
    g.save();
    g.scale(1, H / 360);
    g.beginPath();
    for (const p of rim) g.lineTo(p[0]!, p[1]!);
    g.closePath();
    const wash = g.createLinearGradient(45, 0, 173, 360);
    wash.addColorStop(0, leaf ? '#a4bd43' : wood ? '#f7b556' : '#fff2ce');
    wash.addColorStop(1, leaf ? '#234923' : wood ? '#b86c32' : '#e0bd82');
    g.fillStyle = wash; g.fillRect(0, 0, 512, 360);
    if (leaf) {
      g.strokeStyle = '#d2e76a99'; g.lineWidth = 7; g.stroke();
      for (let n = -3; n <= 3; n++) {
        g.beginPath(); g.moveTo(195, 360); g.quadraticCurveTo(200 + n * 40, 206, 265 + n * 108, n * n * 18); g.stroke();
      }
      for (const [x, y] of [[89, 112], [367, 67], [402, 220], [111, 240]]) {
        g.beginPath(); g.arc(x!, y!, 13, 0, 7); g.fillStyle = '#17382080'; g.fill();
        g.beginPath(); g.arc(x! - 4, y! - 5, 6, 0, 7); g.fillStyle = '#eefbce'; g.fill();
      }
    } else if (wood) {
      for (let n = 0; n < 96; n++) {
        const y = rand() * 360;
        g.strokeStyle = n % 2 ? '#5c28172e' : '#ffdb932f'; g.lineWidth = rand() * 5;
        g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(189, y - 42 * rand(), 240, y + 28 * rand(), 512, y); g.stroke();
      }
    } else {
      g.lineWidth = 3; g.strokeStyle = '#9c533d'; g.strokeRect(19, 23, 474, 313);
      for (let x = 30; x < 490; x += 10) g.fillRect(x, 24, 2, x % 50 ? 7 : 17);
    }
    g.translate(256, leaf ? 160 : 175);
    if (wood && text === '10') g.rotate(Math.PI);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold ' + (leaf ? 259 : wood ? 333 : 253) + 'px Georgia';
    g.fillStyle = leaf ? '#fff5ba' : wood ? '#391606' : '#22192a';
    g.shadowBlur = wood ? 11 : 3; g.shadowColor = wood ? '#501a00' : '#2a1d1880';
    g.fillText(text, 0, 6, leaf ? 394 : 446);
    g.restore(); map.needsUpdate = true;
  }
  group.visible = false;
  return { group, write };
}

export function buildJury() {
  const group = new Group(), pad = new Group(), frog = new Group(), head = new Group();
  const green = { color: '#91ac37' }, cream = { color: '#ffe594' }, ink = { color: '#211425' };
  const k = new Kit(21), lily = new Kit(25), eyes = new Kit(26), tongue = new Kit(27);
  const skin = paint({ local: true });
  lily.rock(0, 0, 0, 0.56, 0.053, 0.48, { color: '#78a344', kind: 'leaf' }, 16);
  for (let i = 0; i < 11; i++) lily.at(0, 0, 0, i * 0.57, () => lily.log([0, 0.055, 0], [0, 0.023, 0.46], 0.014, 0.005, green, 4));
  pad.add(new Mesh(lily.build(), skin), frog);
  k.rock(0, 0.21, 0, 0.237, 0.21, 0.205, green, 14);
  k.rock(0, 0.194, 0.087, 0.208, 0.163, 0.178, cream, 13);
  eyes.rock(0, 0, 0.034, 0.284, 0.155, 0.22, green, 14);
  eyes.rock(0, -0.05, 0.09, 0.257, 0.092, 0.19, cream, 14);
  eyes.tube([[-0.212, -0.066, 0.193], [-0.125, -0.025, 0.26], [0, -0.016, 0.279], [0.125, -0.025, 0.26], [0.212, -0.066, 0.193]], 0.012, ink, 6);
  for (const s of [-1, 1]) {
    k.rock(s * 0.224, 0.14, -0.021, 0.12, 0.123, 0.155, green);
    k.log([s * 0.156, 0.27, 0.13], [s * 0.189, 0.072, 0.23], 0.05, 0.029, green);
    for (const d of [-1, 0, 1]) k.log([s * 0.19, 0.07, 0.23], [s * 0.2 + d * 0.05, 0.05, 0.31], 0.021, 0.015, green, 5);
    const x = s * 0.152;
    eyes.rock(x, 0.119, 0.085, 0.114, 0.122, 0.122, green, 12);
    eyes.rock(x, 0.127, 0.157, 0.102, 0.098, 0.085, cream, 11);
    eyes.rock(x - 0.012, 0.143, 0.226, 0.052, 0.045, 0.028, ink, 10);
    eyes.rock(x - 0.042, 0.126, 0.249, 0.014, 0.013, 0.01, { color: '#ffffff' }, 6);
    eyes.rock(x, 0.184, 0.17, 0.122, 0.061, 0.113, green, 12);
    eyes.rock(s * 0.043, 0.033, 0.251, 0.011, 0.009, 0.008, ink, 6);
  }
  head.add(new Mesh(eyes.build(), skin)); head.position.y = 0.385;
  frog.add(new Mesh(k.build(), skin), head);
  tongue.tube([[0, 0, 0], [0.13, 0.03, 0.09], [0.24, 0.16, 0.10], [0.26, 0.34, 0.08]], 0.029, { color: '#ef786b' }, 8);
  const lick = new Mesh(tongue.build(), skin);
  const cards = [0, 1, 2].map(score);
  group.add(pad, lick, ...cards.map(c => c.group));
  lick.visible = false;
  return { group, pad, head, lick, cards };
}
