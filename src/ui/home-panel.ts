import { cut } from './cut.ts';
import { HOME_WORDS } from './home-words.ts';

export class HomePanel {
  readonly el = document.createElement('section');
  readonly pad = document.createElement('div');
  readonly chalk = document.createElement('div');
  readonly notice = document.createElement('p');
  readonly go = document.createElement('button');
  constructor() {
    this.el.className = 'home-hud';
    this.pad.className = 'home-pad';
    this.chalk.className = 'home-chalk';
    this.notice.className = 'home-notice';
    this.notice.setAttribute('role', 'status');
    this.go.type = 'button';
    this.go.className = 'home-go';
    this.el.hidden = true;
    this.el.append(this.go, this.chalk, this.pad, this.notice);
    this.go.textContent = HOME_WORDS.go;
    cut(this.go,'board',{bite:8});
    const root = document.getElementById('ui')!;
    root.append(this.el);
    queueMicrotask(() => {
      const lamp = root.querySelector<HTMLElement>('.lamp-peg');
      if (lamp) new ResizeObserver(() => {
        this.go.style.top = Math.max(64,lamp.getBoundingClientRect().bottom+6) + 'px';
      }).observe(lamp);
    });
  }
  button(label: string, run: () => void, parent = this.pad): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', run);
    if (parent !== this.chalk && parent.className !== 'home-shelf') cut(b,'board',{bite:6});
    parent.append(b);
    return b;
  }
  paragraph(text: string): void {
    const p = document.createElement('p');
    p.textContent = text;
    this.pad.append(p);
  }
  controls(className = 'home-controls'): HTMLDivElement {
    const line = document.createElement('div');
    line.className = className;
    this.pad.append(line);
    return line;
  }
}
