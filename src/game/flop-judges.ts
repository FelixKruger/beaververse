import { Group, Mesh, Vector3 } from 'three';
import type { Flop } from '../../shared/flop.ts';
import { PLACES } from '../../shared/plan.ts';
import { lettering } from '../town/flop.ts';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';

/** World cards, plus the same legible paper at the bottom of a phone. No invented spectators. */
export class FlopJudges {
  readonly group = new Group();
  private readonly cards = new Group();
  private readonly board = new Group();
  private readonly overlay = document.createElement('div');
  private current: Flop | null = null;
  private began = 0;
  private shown = -1;
  private readonly queue: Flop[] = [];
  get judging(): boolean { return this.current !== null; }
  constructor(root: HTMLElement) {
    this.overlay.style.cssText = 'position:absolute;bottom:110px;left:5%;width:90%;display:flex;gap:6px;justify-content:center;pointer-events:none';
    root.append(this.overlay); this.group.add(this.cards, this.board);
    const kit = new Kit(966);
    kit.log([4.7, -0.2, 5.5], [4.7, 2.1, 5.5], 0.1, 0.08, { color: '#8a5a34', kind: 'wood' });
    kit.block(4.7, 1.5, 5.5, 3.3, 1.25, 0.18, { color: '#8a5a34', kind: 'wood' });
    // Frog, on its own small leaf, beside the ring.
    kit.rock(2.4, 0.77, 3.5, 0.6, 0.04, 0.55, { color: '#477343', kind: 'leaf' }, 9);
    kit.rock(2.4, 0.9, 3.5, 0.23, 0.17, 0.24, { color: '#78904a' }, 8);
    for (const x of [2.29, 2.51]) { kit.rock(x, 1.06, 3.64, 0.075, 0.08, 0.06, { color: '#b2b660' }, 6); kit.rock(x, 1.08, 3.69, 0.03, 0.035, 0.02, { color: '#201c16' }, 5); }
    this.group.add(new Mesh(kit.build(), paint()));
    this.updateBoard([]);
  }
  receive(flop: Flop | null, best: Flop[]): void { this.updateBoard(best); if (flop) this.queue.push(flop); }
  private clear(group: Group): void { for (const c of [...group.children]) { group.remove(c); const m = c as import('three').Mesh; m.geometry?.dispose(); const mat = m.material as import('three').MeshBasicMaterial; mat?.map?.dispose(); mat?.dispose(); } }
  private updateBoard(best: Flop[]): void {
    this.clear(this.board);
    const text = best.length ? best.map((f, i) => `${i + 1}. ${f.name}  ${f.score.toFixed(1)}`).join('\n') : 'No flops tonight. Yet.';
    this.board.add(lettering(`Tonight's flops\n${text}`, [4.7, 1.5, 5.61], 3.1, 1.1));
  }
  tick(now: number, camera: Vector3, inTown: boolean): void {
    this.group.visible = inTown;
    this.overlay.style.bottom = innerWidth < 600 ? '220px' : '110px';
    if (this.current && now - this.began > 11) { this.current = null; this.clear(this.cards); this.overlay.replaceChildren(); }
    if (!this.current && this.queue.length) { this.current = this.queue.shift()!; this.began = now; this.shown = -1; }
    const f = this.current; if (!f) return;
    const count = Math.min(3, 1 + Math.floor((now - this.began) / 0.85));
    if (count !== this.shown) {
      this.shown = count; this.overlay.replaceChildren(); this.clear(this.cards);
      const positions: [number, number, number][] = [[PLACES.steward.x, 3.3, PLACES.steward.z], [0.6, 2.9, -7], [2.4, 1.5, 3.5]];
      for (let i = 0; i < count; i++) {
        const card = lettering(f.cards[i]!, positions[i]!, i === 2 ? 0.8 : 1.2, i === 2 ? 0.6 : 0.9, ['#eee5cf', '#bc8c51', '#8caa68'][i]);
        if (i === 1 && f.cards[i] === '10' && !f.bell) card.userData.upside = true;
        this.cards.add(card);
        const el = document.createElement('div'); el.style.cssText = `background:${['#eee5cf', '#bc8c51', '#8caa68'][i]};color:#30261b;border:2px solid #715535;border-radius:${i === 2 ? '40% 8%' : '4px'};padding:8px;max-width:30%;font:12px Georgia;text-align:center`;
        const title = document.createElement('strong'); title.textContent = `${['Bramble', 'Old Plonk', 'Frog'][i]} · ${f.cards[i]}`; title.style.fontSize = '20px'; el.append(title, document.createElement('br'), document.createTextNode(f.lines[i]!)); this.overlay.append(el);
      }
    }
    this.overlay.style.display = inTown ? 'flex' : 'none';
    for (const card of this.cards.children) { card.lookAt(camera); if (card.userData.upside) card.rotateZ(Math.PI); }
  }
}
