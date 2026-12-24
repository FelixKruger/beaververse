const css = `
.home-hud{position:fixed;inset:0;z-index:30;pointer-events:none;font-family:system-ui,sans-serif;color:#fff2d6}
.home-hud[hidden],.home-pad:empty,.home-chalk:empty{display:none}
.home-hud button,.home-hud input,.home-hud select{pointer-events:auto;font:inherit;min-height:44px}
.home-go,.home-pad button,.home-pad select{color:#fcf0d6;background:#2b241bcc;border:1px solid #a58d63;border-radius:14px;padding:.48rem .74rem}
.home-go{position:absolute;right:18px;bottom:max(122px,calc(env(safe-area-inset-bottom) + 98px));box-shadow:0 4px 18px #140f0a69}
body.building-home #ui :is(#grip,.stick,.jump,.low){display:none}
.home-pad{position:absolute;right:14px;bottom:max(16px,env(safe-area-inset-bottom));width:min(340px,calc(100% - 28px));max-height:43vh;overflow:auto;box-sizing:border-box;padding:12px;background:#271f19ef;border:1px solid #ad956b;border-radius:18px;box-shadow:0 8px 35px #17110ca6;pointer-events:auto}
.home-pad p{margin:.2rem 0 .65rem;line-height:1.35}
.home-pad .home-main{color:#271d14;background:#e9c98e;font-weight:650}
.home-controls{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-top:7px}
.home-controls button[aria-pressed=true]{background:#6d5739;border-color:#f1d7a9}
.home-shelf{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-top:8px}
.home-shelf button{font-size:.82rem;padding:.24rem;line-height:1.15}
.home-chalk{position:absolute;inset:0;pointer-events:none}
.home-chalk button{position:absolute;min-width:46px;min-height:46px;transform:translate(-50%,-50%);border:2px solid #fff0bf;border-radius:50%;background:#5c4b358f;color:#fff6db;font-size:24px;line-height:1;box-shadow:0 0 15px #ffe9ad88;touch-action:none}
.home-notice{position:absolute;left:50%;top:12%;transform:translateX(-50%);background:#292019e8;border-radius:10px;padding:9px 15px;text-align:center;width:max-content;max-width:80%;margin:0}
.home-notice:empty{display:none}
.home-pad input{width:100%;box-sizing:border-box;color:#2b2018;background:#f5e5c8;border-radius:8px;border:1px solid #b99c67;padding:6px 10px}
@media(max-width:600px){.home-pad{right:9px;width:calc(100% - 18px);padding:9px}.home-go{right:12px;bottom:127px}.home-pad button{padding:.32rem .5rem}.home-controls{gap:4px}}
`;
export class HomePanel {
  readonly el = document.createElement('section');
  readonly pad = document.createElement('div');
  readonly chalk = document.createElement('div');
  readonly notice = document.createElement('p');
  readonly go = document.createElement('button');
  constructor() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    this.el.className = 'home-hud';
    this.pad.className = 'home-pad';
    this.chalk.className = 'home-chalk';
    this.notice.className = 'home-notice';
    this.notice.setAttribute('role', 'status');
    this.go.type = 'button';
    this.go.className = 'home-go';
    this.el.hidden = true;
    this.el.append(this.go, this.chalk, this.pad, this.notice);
    document.body.append(this.el);
  }
  button(label: string, run: () => void, parent = this.pad): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', run);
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
