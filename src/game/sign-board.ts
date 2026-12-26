import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { NEED, themeCalled } from '../../shared/together.ts';
import type { TogetherNow } from '../ui/contributions.ts';
import { BUILD, PANEL, TOGETHER } from '../ui/words.ts';
import type { Object3D } from 'three';

/** The board everyone lands in front of. The number is always the true one. */
export class SignBoard {
  private readonly canvas = document.createElement('canvas');
  private readonly map = new CanvasTexture(this.canvas);
  private readonly face = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: this.map, transparent: true, depthWrite: false }));
  private count = 0;
  private together: TogetherNow | null = null;

  attach(village: Object3D): void {
    const s = village.userData.sign as { at: [number, number, number]; yaw: number; w: number; h: number } | undefined;
    if (!s || this.face.parent) return;
    this.canvas.width = 760; this.canvas.height = Math.round((760 * s.h) / s.w);
    this.face.scale.set(s.w, s.h, 1);
    this.face.position.set(...s.at);
    this.face.rotation.y = s.yaw;
    village.add(this.face);
    this.write(this.count);
  }

  write(logs: number, together = this.together): void {
    this.count = logs; this.together = together;
    const g = this.canvas.getContext('2d')!, { width: w, height: h } = this.canvas;
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // Cut twice: a dark groove, then the pale wood on its lower lip.
    const cut = (text: string, y: number, size: number) => { const font = (n: number) => { g.font = `700 ${n}px Rockwell, "Roboto Slab", Georgia, serif`; }; font(size); font(size * Math.min(1, (w * 0.9) / g.measureText(text).width)); g.fillStyle = 'rgba(255, 214, 150, 0.55)'; g.fillText(text, w / 2 + 1, y + size * 0.045); g.fillStyle = 'rgba(38, 20, 10, 0.92)'; g.fillText(text, w / 2, y); };
    cut('NEARLY', h * 0.31, h * 0.36);
    cut(logs === 1 ? 'Held up by one log.' : `Held up by ${logs} logs.`, h * 0.64, h * 0.135);
    const theme = themeCalled(together?.theme);
    cut(theme ? TOGETHER.sign(theme.name, together!.have, NEED) : PANEL.build + ' \u00b7 ' + BUILD.leave, h * 0.82, h * 0.104);
    this.map.needsUpdate = true;
  }
}
