// One tap makes a picture of what you see, without any buttons on it, on a small paper card that says where it was.
import type { Game } from './game.ts';
import { spotWords } from './valley-words.ts';
import { spotOf } from '../../shared/where.ts';
import { cut } from '../ui/cut.ts';
import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';

const WORDS = {
  label: 'Take a picture', send: 'Send it', copy: 'Copy the picture', save: 'Save it', link: 'Copy a link to this spot', face: 'Turn round and wave', close: 'Close',
  copied: 'The picture is copied. Paste it where you like.', saved: 'Saved.', failed: 'Your browser would not do that. Try “Save it”.',
};
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export class Photo {
  private readonly game: Game;
  private readonly root: HTMLElement;
  private el: HTMLElement | null = null;
  private busy = false;
  constructor(game: Game, root: HTMLElement) {
    this.game = game; this.root = root;
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.el) { e.preventDefault(); e.stopImmediatePropagation(); this.close(); } }, true);
  }
  get open(): boolean { return this.el !== null; }

  async take(face = false): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      this.close();
      const { game } = this;
      if (face && game.me.state === 'free') {
        const cam = game.stage.camera.position;
        game.me.yaw = Math.atan2(cam.x - game.me.at.x, cam.z - game.me.at.z);
        game.meeting.waveFor(1.6, game.now);
        await wait(700);
      }
      const flash = h('div', { class: 'flash' });
      this.root.append(flash); setTimeout(() => flash.remove(), 420);
      const card = this.card(game.stage.still(), this.where());
      const blob = await new Promise<Blob | null>((ok) => card.toBlob(ok, 'image/jpeg', 0.92));
      if (blob) this.show(blob);
    } finally { this.busy = false; }
  }

  close(): void { if (!this.el) return; URL.revokeObjectURL(this.el.querySelector('img')!.src); this.el.remove(); this.el = null; }

  /** The words under the picture: where this is, and nothing about who. */
  private where(): string {
    const { game } = this, island = game.phase === 'isle' ? game.sailing.title : null, { at } = game.me;
    const said = island ? `on ${island}` : spotWords(spotOf(at.x, at.y, at.z));
    return said.charAt(0).toUpperCase() + said.slice(1);
  }

  private card(photo: HTMLCanvasElement, where: string): HTMLCanvasElement {
    const { width: w, height: t } = photo, edge = Math.min(w, t), pad = Math.round(edge * 0.034), strip = Math.round(edge * 0.105);
    const c = document.createElement('canvas'), g = c.getContext('2d')!, font = getComputedStyle(this.root).getPropertyValue('--speak') || 'Georgia, serif';
    c.width = w + pad * 2; c.height = t + pad + strip;
    g.fillStyle = '#f4e5c4'; g.fillRect(0, 0, c.width, c.height);
    // Fibres in the paper, the same every time.
    for (let i = 0, s = 7; i < 260; i++) { s = (s * 16807) % 2147483647; const x = (s % 9973) / 9973 * c.width; s = (s * 16807) % 2147483647; const y = (s % 9967) / 9967 * c.height, l = edge * (0.004 + (s % 13) * 0.0009); g.strokeStyle = i % 3 ? 'rgba(120,84,44,.10)' : 'rgba(255,250,236,.5)'; g.lineWidth = edge * 0.0011; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l * Math.cos(i), y + l * Math.sin(i)); g.stroke(); }
    g.drawImage(photo, pad, pad);
    g.strokeStyle = 'rgba(36,21,14,.35)'; g.lineWidth = Math.max(1, edge * 0.0016); g.strokeRect(pad, pad, w, t);
    const line = pad + t + strip * 0.54, host = location.host;
    g.textBaseline = 'middle';
    // Shrink long places until both ends of the strip fit.
    let size = strip * 0.42, small = strip * 0.23;
    const room = w - strip * 0.5;
    for (;;) { g.font = `600 ${size}px ${font}`; const a = g.measureText(where).width; g.font = `500 ${small}px ${font}`; if (a + g.measureText(host).width < room || size < 8) break; size *= 0.94; small *= 0.96; }
    g.fillStyle = '#24150e'; g.font = `600 ${size}px ${font}`; g.textAlign = 'left'; g.fillText(where, pad * 1.4, line);
    g.fillStyle = '#7a5a3c'; g.font = `500 ${small}px ${font}`; g.textAlign = 'right'; g.fillText(host, c.width - pad * 1.4, line + strip * 0.04);
    return c;
  }

  private show(blob: Blob): void {
    const { game } = this, name = `nearly-${this.where().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.jpg`, file = new File([blob], name, { type: blob.type }), src = URL.createObjectURL(blob);
    const phone = matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [file] });
    const peg = (label: string, act: () => void, stock: 'board' | 'card' = 'card') => cut(h('button', { type: 'button', class: stock === 'board' ? 'peg' : 'slip', onclick: act }, label), stock);
    const send = () => {
      const { text, url } = game.meeting.linkHere();
      void navigator.share({ files: [file], text: url ? `${text} ${url}` : text }).catch(() => undefined);
    };
    const copy = async () => {
      try {
        const img = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d')!.drawImage(img, 0, 0);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png')) })]);
        game.ui.line(WORDS.copied, 5);
      } catch { game.ui.line(WORDS.failed, 6); }
    };
    const save = () => { h('a', { href: src, download: name }).click(); game.ui.line(WORDS.saved, 3); };
    const shut = h('button', { type: 'button', class: 'round', 'aria-label': WORDS.close, onclick: () => this.close() }, icon('close', 22));
    this.el = h('div', { class: 'photo', role: 'dialog', 'aria-label': WORDS.label, onpointerdown: (e: PointerEvent) => { if (e.target === this.el) this.close(); } },
      h('figure', {}, h('img', { src, alt: this.where() }), shut),
      h('div', { class: 'choices' }, phone ? peg(WORDS.send, send, 'board') : peg(WORDS.copy, () => void copy(), 'board'), peg(WORDS.save, save), phone ? '' : peg(WORDS.link, () => game.meeting.comeHere()), peg(WORDS.face, () => void this.take(true))));
    this.root.append(this.el);
  }
}
export const PHOTO_LABEL = WORDS.label;
