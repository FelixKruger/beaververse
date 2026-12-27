import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { LOTS } from '../../shared/far-places.ts';
import { HOME, PAINTS, PIECES, ROOFS, applyHomeSteps, showPlot, tall, workCount } from '../../shared/home.ts';
import type { Cell, HomePlot, HomeStep, Piece, Placement } from '../../shared/home.ts';
import type { HomeAction, HomeNotice, HomeOffer } from '../../shared/home-room.ts';
import { LODGES, STARTERS, roofPatch, sketchLodge, starter } from '../../shared/home-starters.ts';
import type { Lodge } from '../../shared/home-starters.ts';
import { SCALE } from '../../shared/log.ts';
import type { ToYou } from '../../shared/protocol.ts';
import type { Stage } from '../engine/stage.ts';
import type { Shot } from '../play/eye.ts';
import { drawing } from '../ui/home-drawing.ts';
import { HomePanel } from '../ui/home-panel.ts';
import { HOME_WORDS as words } from '../ui/home-words.ts';
import { HomeView, homeAt, homeCell, lotOf } from './view.ts';

const previews = LODGES.map((_,i)=>starter(i as Lodge).flatMap(s=>s.do==='place'?[s.part]:[]));
const patches = LODGES.map((_,i)=>roofPatch(i as Lodge));
const trays = [words.suggest, 'Stand', 'Walls', 'Tops', 'Home', 'Water'];
const shelf = Object.keys(PIECES).filter(p => p !== 'ornament') as Piece[];
interface Paws {
  send: (m: HomeAction, travel?: boolean) => void;
  clock: () => number;
  me: () => string;
  name: () => string;
  neighbours: () => { id: string; name: string }[];
  talk: (text: string) => void;
  sit: (at: [number, number, number], yaw: number) => void;
  land: (at: [number, number, number], yaw: number) => void;
  note: (note: number, at: [number, number, number]) => void;
}
export class HomeController {
  readonly view: HomeView;
  readonly panel = new HomePanel();
  open = false;
  founding = false;
  editing = false;
  row = 0;
  rows = 1;
  lot = '';
  selected = '';
  plots: HomePlot[] = [];
  private ownLot: string | null = null;
  private canEdit = new Set<string>();
  private piece: Piece = 'planter';
  private tint?: number;
  private style: Lodge = 0;
  private preview = 0;
  private tray = 0;
  private turn = 0;
  private free = false;
  private mark: string | null = null;
  private offer: HomeOffer | null = null;
  private next = 1;
  private orbit = .34;
  private pitch = .17;
  private zoom = 9;
  private workNote = '';
  private tutorialFinished = false;
  private noticeUntil = 0;
  private ghostKey = '!';
  private pending = false;
  private undoLoop = 0;
  private undoWait = 0;
  private hover: Cell | null = null;
  private pinch = 0;
  private readonly touches = new Map<number, [number, number]>();
  private targets: Placement[] = [];
  private buttons: HTMLButtonElement[] = [];
  private readonly ray = new Raycaster();
  private readonly stage: Stage;
  private readonly paws: Paws;
  private readonly vector = new Vector3();
  private drag: { x: number; y: number; orbit: boolean; swept: boolean; at: number; part?: Placement; lifted?: boolean } | null = null;

  /** What the button by the lantern does. */
  onGo: () => void = () => this.visit();
  onMake: () => void = () => {};
  constructor(stage: Stage, canvas: HTMLElement, paws: Paws) {
    this.stage = stage;
    this.view = new HomeView(stage);
    this.paws = paws;
    this.panel.go.onclick = () => this.onGo(); this.panel.make.onclick = () => this.onMake();
    canvas.addEventListener('contextmenu', e => { if (this.editing || this.founding) e.preventDefault(); });
    canvas.addEventListener('pointerdown', e => this.down(e), true);
    canvas.addEventListener('pointermove', e => this.move(e), true);
    canvas.addEventListener('pointerup', e => this.up(e), true);
    canvas.addEventListener('pointercancel', e => { this.drag = null; this.touches.delete(e.pointerId); this.pinch = 0; }, true);
    canvas.addEventListener('wheel', e => {
      if (!this.editing && !this.founding) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.shiftKey || this.founding) this.zoom = Math.max(5, Math.min(30, this.zoom + e.deltaY * .012));
      else this.rotate(e.deltaY > 0 ? 1 : -1);
    }, { passive: false, capture: true });
    addEventListener('keydown', e => this.key(e), true);
    const endUndo = () => {
      clearTimeout(this.undoWait); clearInterval(this.undoLoop);
      if (this.undoLoop) { this.undoLoop = 0; this.draw(); }
    };
    addEventListener('pointerup', endUndo);
    addEventListener('pointercancel', endUndo);
    addEventListener('blur', endUndo);
  }
  /** Where your own plot lies, for the map. */
  get mine(): readonly [number, number] | null { const l = LOTS.find(q => q.id === this.ownLot); return l ? [l.x, l.z] : null; }
  get current(): HomePlot | undefined { return this.plots.find(p => p.owner === this.selected); }
  get here(): boolean { return this.open && (this.editing || this.founding || !!this.offer || !!this.current?.work); }
  visit(owner?: string, row?: number): void {
    this.open = true; this.founding = false; this.editing = false; this.mark = null;
    this.paws.send({ action: 'open', ...(owner ? { visit: owner } : {}), ...(row === undefined ? {} : { row }) }, true);
    this.draw();
  }
  close(): void {
    this.open = this.founding = this.editing = false;
    this.mark = null;
    this.view.cutaway.value = false;
    this.ghostKey = '';
    this.view.ghost(undefined, []);
    this.draw();
  }
  receive(m: Extract<ToYou, HomeNotice | { t: 'home-land' }>): void {
    if (m.t === 'home-land') { this.paws.land(m.at, m.yaw); return; }
    if (m.t === 'home-line') { this.line(m.text); return; }
    if (m.t === 'home-offer') {
      this.offer = m.offer;
      if (m.offer) { this.founding = false; this.open = true; this.editing = false; this.selected = m.offer.plot; }
    } else if (m.t === 'home-row') {
      this.row = m.row; this.rows = m.rows; this.lot = m.lot; this.plots = m.plots; this.ownLot = m.yours;
      this.canEdit = new Set(m.canEdit);
      this.selected = m.visit ?? m.plots.find(p => p.owner === this.paws.me())?.owner ?? '';
    } else {
      if (m.row !== this.row) return;
      this.rows = m.rows;
      const last = this.plots.find(p => p.owner === m.owner);
      this.plots = this.plots.filter(p => p.owner !== m.owner);
      if (m.plot) this.plots.push(m.plot);
      if (m.mayEdit) this.canEdit.add(m.owner); else this.canEdit.delete(m.owner);
      if (m.owner === this.paws.me() && m.plot && !last) {
        this.selected = m.owner; this.lot = m.plot.lot; this.ownLot = m.plot.lot; this.founding = false; this.editing = true;
      }
      if (m.owner === this.selected && m.plot && last && !last.work && !m.plot.work && m.plot.rev !== last.rev) {
        const added = m.plot.parts.find(q=>!last.parts.some(a=>a.id===q.id));
        const lifted = last.parts.find(q=>!m.plot!.parts.some(a=>a.id===q.id));
        const piece = added ?? lifted, lot = lotOf(m.plot.lot);
        if (piece && lot) this.landNote(lot,piece,m.plot.parts.length,!!lifted);
        if (this.pending && added) { this.mark = added.id; this.tray = 0; }
      }
      if (m.owner === this.paws.me() && last && m.plot && !last.parts.some(p => p.id === 'roof-patch') && m.plot.parts.some(p => p.id === 'roof-patch')) {
        this.line(words.roofReady);
        this.mark = null;
        if (!this.tutorialFinished) { this.editing = false; this.tutorialFinished = true; }
      }
      this.pending = false;
    }
    this.view.stakeName = this.paws.name();
    this.view.plots(this.plots, this.selected, this.current ? '' : this.lot);
    this.ghostKey = '!';
    if (!this.undoLoop) this.draw();
  }
  private landNote(lot: NonNullable<ReturnType<typeof lotOf>>, piece: Placement, count: number, back = false) {
    const at = homeAt(lot,piece.at);
    this.view.puff(at,this.paws.clock());
    this.paws.note(SCALE[((count+(back?1:0))*5+3)%SCALE.length]!,at.toArray());
  }
  refused(why: string): void {
    this.pending = false;
    if (this.undoLoop) { clearInterval(this.undoLoop); this.undoLoop = 0; this.draw(); }
    this.line(why);
  }
  private line(text: string): void { this.panel.notice.textContent = text; this.noticeUntil = performance.now() + 5000; }
  private send(step: HomeAction): void { this.paws.send(step); }
  private change(...steps: HomeStep[]): void {
    const p = this.current;
    if (!p || this.pending) return;
    this.pending = true;
    this.send({ action: 'edit', plot: p.owner, base: p.rev, steps });
  }
  private draw(): void {
    const ui = this.panel, p = this.current;
    document.body.classList.toggle('building-home', this.open);
    ui.row.hidden = this.open;
    ui.pad.replaceChildren();
    if (!this.open) { ui.chalk.replaceChildren(); this.buttons = []; return; }
    const top = ui.controls();
    ui.button(words.done, () => this.close(), top);
    if (!p && !this.founding && !this.ownLot) {
      ui.paragraph(words.stakeName(this.paws.name()));
      ui.button(words.stake, () => { this.founding = true; this.preview = performance.now(); this.draw(); }, top).className = 'home-main';
    }
    if (!this.editing && this.rows > 1) {
      if (this.ownLot && p?.owner !== this.paws.me()) ui.button(words.myRow, () => this.visit(), top);
      if (this.row > 0) ui.button('‹', () => this.visit(undefined, this.row - 1), top).ariaLabel = words.previous;
      if (this.row + 1 < this.rows) ui.button('›', () => this.visit(undefined, this.row + 1), top).ariaLabel = words.next;
    }
    if (this.founding) {
      ui.paragraph(words.choose);
      const picks = ui.controls();
      LODGES.slice(0,STARTERS).forEach((name, index) => ui.button(name, () => {
        this.style = index as Lodge;
        this.send({ action: 'starter', style: this.style });
      }, picks));
      const box = document.createElement('input');
      box.placeholder = words.sketchHint; box.setAttribute('aria-label', words.sketch);
      ui.pad.append(box);
      ui.button(words.sketch, () => {
        if (!box.value.trim()) return;
        this.style = sketchLodge(box.value);
        this.send({ action: 'starter', style: this.style });
      }, picks);
      return;
    }
    if (this.offer) {
      const o = this.offer;
      ui.paragraph(o.name);
      const pick = ui.controls();
      ui.button(words.goAhead, () => this.send({ action: 'answer', id: o.id, yes: true }), pick).className = 'home-main';
      ui.button(words.decline, () => this.send({ action: 'answer', id: o.id, yes: false }), pick);
      const talk = document.createElement('input');
      talk.placeholder = words.say; talk.ariaLabel = words.say; talk.maxLength = 240;
      talk.onkeydown = e => { if (e.key === 'Enter' && talk.value.trim()) { this.paws.talk(talk.value.trim()); this.send({ action: 'answer', id: o.id, yes: false }); } };
      ui.pad.append(talk);
      return;
    }
    if (p) {
      if (p.name && !this.editing) ui.paragraph(p.name + '’s lodge');
      if (p.from) ui.paragraph(words.from(p.from));
      if (p.work) {
        ui.paragraph(p.work.agent ? p.work.name : words.building);
        if (p.owner === this.paws.me() && p.work.agent) {
          ui.button(words.stop, () => this.send({ action: 'stop', plot: p.owner }), top).className = 'home-main';
          if (!this.editing) ui.button(words.buildBeside, () => { this.editing = true; this.draw(); }, top);
          if (this.editing) this.builder(p);
        }
        return;
      }
      if (!this.editing && !p.hedge) {
        const gate = p.parts.find(q => q.piece === 'gate');
        if (gate) ui.button(this.view.gateOpen(gate.id) ? words.closeGate : words.gate, () => { this.view.toggle(gate.id); this.draw(); }, top);
        const seat = p.parts.find(q => q.piece === 'stump' || q.piece === 'bed'), l = lotOf(p.lot);
        if (seat && l) ui.button(words.sit, () => {
          const [x, y, z] = seat.at;
          this.paws.sit(homeAt(l, [x, y + .88, z]).toArray(), l.yaw + seat.turn * Math.PI / 12);
        }, top);
      }
      if (this.canEdit.has(p.owner)) {
        if (!this.editing) ui.button(words.build, () => { this.editing = true; this.draw(); }, top).className = 'home-main';
        else this.builder(p);
        if (p.owner === this.paws.me() && !this.editing) {
          if (p.parts.some(q => q.agent)) ui.button(words.takeBack, () => this.send({ action: 'take-back', plot: p.owner }), top);
          this.friends(p);
        }
      } else if (!p.hedge) {
        ui.button(words.knock, () => this.send({ action: 'knock', plot: p.owner }), top);
        ui.button(words.gift, () => this.send({ action: 'gift', plot: p.owner, step: { do: 'place', part: { id: this.id(), piece: 'lantern', at: [3, 0, 10], turn: 0 } } }), top);
        if (p.gap) ui.button(words.fill, () => this.send({ action: 'fill', plot: p.owner, step: { do: 'place', part: { id: this.id(), piece: 'stump', at: p.gap!, turn: 0 } } }), top);
        if (!this.plots.some(q => q.owner === this.paws.me())) ui.button(words.copy, () => this.send({ action: 'copy', plot: p.owner }), top);
        ui.button(words.report, () => this.send({ action: 'report', plot: p.owner }), top);
      }
    }
    if (!this.editing && this.plots.some(p => p.owner !== this.selected && !p.hedge)) {
      const select = document.createElement('select');
      select.setAttribute('aria-label', words.other);
      select.add(new Option(words.other, ''));
      for (const q of this.plots) if (q.owner !== this.selected && !q.hedge) select.add(new Option(q.name, q.owner));
      select.onchange = () => { if (select.value) this.visit(select.value); };
      ui.controls().append(select);
    }
  }
  private friends(p: HomePlot): void {
    const others = this.paws.neighbours();
    if (!others.length) return;
    const ui = this.panel, select = document.createElement('select'), line = ui.controls();
    select.ariaLabel = words.friend;
    select.add(new Option(words.friend, ''));
    for (const q of others) select.add(new Option(q.name, q.id));
    line.append(select);
    for (const [label, yes, visitOnly] of [[words.visitPaw, true, true], [words.alwaysPaw, true, false], [words.revoke, false, false]] as const) {
      const button = ui.button(label, () => this.send({ action: 'friend', plot: p.owner, friend: select.value, yes, visitOnly }), line);
      button.hidden = true;
      select.addEventListener('change', () => { button.hidden = !select.value; });
    }
    const back = ui.button(words.friendBack, () => this.send({ action: 'friend-back', plot: p.owner, friend: select.value }), line);
    back.hidden = true;
    select.addEventListener('change', () => { back.hidden = !select.value; });
  }
  private builder(p: HomePlot): void {
    const ui = this.panel, tools = ui.pad.firstElementChild as HTMLDivElement;
    const patch = this.patch(p);
    ui.paragraph(patch ? words.patch : words.wood(HOME.pieces - p.parts.length));
    if (p.owner === this.paws.me()) {
      let held = false, origin = 0, forward = false;
      const back = ui.button(words.back, () => { if (!held) this.send({action:'undo',plot:p.owner}); }, tools);
      back.style.touchAction = 'none';
      back.onpointerdown = e => {
        back.setPointerCapture(e.pointerId);
        held = forward = false;
        origin = e.clientX;
        this.undoWait = window.setTimeout(() => {
          held = true;
          const frame = () => {
            if (!this.editing || this.current?.owner !== p.owner || this.pending) return;
            this.pending = true;
            this.send({action:forward?'redo':'undo',plot:p.owner});
          };
          frame();
          this.undoLoop = window.setInterval(frame,165);
        },360);
      };
      back.onpointermove = e => { if (held) forward = e.clientX > origin + 42; };
      back.oncontextmenu = e => e.preventDefault();
      ui.button(words.forward, () => this.send({ action: 'redo', plot: p.owner }), tools);
    }
    if (patch) return;
    ui.button(words.turn, () => this.rotate(), tools);
    if (p.owner === this.paws.me() && p.parts.some(q => q.agent)) ui.button(words.takeBack, () => this.send({ action: 'take-back', plot: p.owner }), tools);
    ui.button(words.free, () => { this.free = !this.free; this.draw(); }, tools).setAttribute('aria-pressed', String(this.free));
    if (this.mark) {
      const selection = p.parts.find(q => q.id === this.mark);
      if (selection) {
        if (!selection.thing) ui.button(words.copyPiece, () => this.copy(selection), tools);
        if (selection.piece === 'gate') ui.button(this.view.gateOpen(selection.id) ? words.closeGate : words.gate, () => { this.view.toggle(selection.id); this.draw(); }, tools);
        ui.button(words.paint, () => this.change({ do: 'paint', id: selection.id, paint: ((selection.paint ?? -1) + 1) % PAINTS.length }), tools);
        ui.button(words.remove, () => this.change({ do: 'remove', id: selection.id }), tools);
        ui.button(words.mark, () => this.send({ action: 'gap', plot: p.owner, at: selection.at }), tools);
      }
    }
    const tabs = ui.controls('home-tabs');
    trays.forEach((name, i) => ui.button(name, () => { this.tray = i; this.pickShelf(0); }, tabs).setAttribute('aria-pressed', String(this.tray === i)));
    const stock = ui.controls('home-shelf');
    for (const [index,item] of this.stock().entries()) {
      const button = ui.button(PIECES[item][0], () => this.pickShelf(index), stock);
      button.prepend(drawing(item));
      button.setAttribute('aria-pressed', String(this.piece === item));
    }
    const chosen = stock.querySelector('button[aria-pressed=true]') as HTMLElement | null;
    if (chosen) stock.scrollLeft = chosen.offsetLeft-stock.offsetLeft-stock.clientWidth/2+chosen.offsetWidth/2;
  }
  private copy(p: Placement) {
    if (p.thing) return;
    this.piece = p.piece; this.tint = p.paint; this.turn = p.turn; this.mark = null;
    this.tray = trays.indexOf(PIECES[p.piece][1]); this.ghostKey = ''; this.draw();
  }
  private stock(): Piece[] {
    if (this.tray) return shelf.filter(p => PIECES[p][1] === trays[this.tray]);
    const last = this.current?.parts.at(-1)?.piece;
    if (last && PIECES[last][1] === 'Water') return ['pool','dam-log','gate','flume','wheel','spout'];
    if (last && PIECES[last][1] === 'Walls') return ['stick-dome','shingle','turf','amber-window','round-door','chimney'];
    if (!last || last==='footing' || last==='deck') return ['log-wall','round-door','amber-window','round-corner','steps','post'];
    return ['planter','lantern','bed','stump','awning','rope'];
  }
  private pickShelf(index: number): void {
    const item = this.stock()[index];
    if (item) { this.piece = item; this.tint = undefined; this.mark = null; this.ghostKey = ''; this.draw(); }
  }
  private id(): string { return 'paw-' + Date.now().toString(36) + '-' + this.next++; }
  private patch(p: HomePlot): Placement | null {
    const starterId = p.parts.length > 0 && p.parts[0]?.job?.startsWith('starter-') ? p.parts[0].job : '';
    if (!starterId || p.work || p.parts.some(q => q.id === 'roof-patch')) return null;
    const style = Number(starterId.slice(-1)) as Lodge;
    if (!starterId.startsWith('starter-v2-')) return {id:'roof-patch',piece:'stick-dome',at:style===1?[0,4,4]:[2,4,2],turn:0};
    return patches[style];
  }
  private rotate(direction = 1): void {
    const q = this.current?.parts.find(q => q.id === this.mark);
    const amount = this.free ? 1 : 6;
    if (q) this.change({ do: 'move', id: q.id, at: q.at, turn: (q.turn + direction * amount + 24) % 24 });
    else { this.turn = (this.turn + direction * amount + 24) % 24; this.ghostKey = ''; }
  }
  private place(target: Placement): void {
    this.change({ do: 'place', part: { ...target, id: target.id === 'roof-patch' ? target.id : this.id() } });
  }
  private key(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || !this.open) return;
    const p = this.current, key = e.key.toLowerCase();
    if (key === 'b' || (key === 'escape' && this.here)) { this.close(); e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!p || !this.editing) return;
    let used = true;
    if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y')) this.send({ action: key === 'y' || e.shiftKey ? 'redo' : 'undo', plot: p.owner });
    else if (key === 'r') this.rotate();
    else if (key === 'x' && this.mark) this.change({ do: 'remove', id: this.mark });
    else if (key === 'q' && this.mark) { const q = p.parts.find(q => q.id === this.mark); if (q) this.copy(q); }
    else if (/^[1-6]$/.test(key)) this.pickShelf(Number(key) - 1);
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  }
  private screenCell(x: number, y: number): Cell | null {
    const l = lotOf(this.current?.lot ?? this.lot);
    if (!l) return null;
    this.ray.setFromCamera(new Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), this.stage.camera);
    const hit = this.ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -homeAt(l, [0, 0, 0]).y), this.vector);
    return hit ? homeCell(l, hit) : null;
  }
  private pickPart(x: number, y: number): Placement | undefined {
    const lot = lotOf(this.current?.lot ?? this.lot);
    if (!lot || !this.current) return undefined;
    let nearest: Placement | undefined, distance = 36;
    for (const p of this.current.parts) {
      const [px, py, depth] = this.screen(homeAt(lot, [p.at[0], p.at[1] + tall(p.piece) / 2, p.at[2]]));
      const d = Math.hypot(px - x, py - y);
      if (d < distance && depth >= -1 && depth <= 1) { nearest = p; distance = d; }
    }
    return nearest;
  }
  private down(e: PointerEvent): void {
    if (!this.here || this.offer) return;
    if (e.pointerType === 'touch') this.touches.set(e.pointerId, [e.clientX, e.clientY]);
    const part = this.pickPart(e.clientX, e.clientY);
    this.drag = { x: e.clientX, y: e.clientY, orbit: e.button === 2 || this.founding || e.pointerType === 'touch' && !part && !this.nearest(e.clientX, e.clientY), swept: false, at: performance.now(), part };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.stopImmediatePropagation();
  }
  private move(e: PointerEvent): void {
    if (!this.here || this.offer) return;
    const d = this.drag;
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.touches.size === 2) {
      const [a, b] = [...this.touches.values()];
      const gap = Math.hypot(a![0] - b![0], a![1] - b![1]);
      if (this.pinch) this.zoom = Math.min(30, Math.max(5, this.zoom + (this.pinch - gap) * .04));
      this.pinch = gap;
      e.stopImmediatePropagation(); return;
    }
    if (d?.orbit) {
      this.orbit -= (e.clientX - d.x) * .008;
      this.pitch = Math.min(1.3, Math.max(.25, this.pitch + (e.clientY - d.y) * .006));
      d.x = e.clientX; d.y = e.clientY;
    } else {
      this.hover = this.screenCell(e.clientX, e.clientY);
      if (d?.part && (d.lifted || performance.now() - d.at > 330) && this.hover && this.editing) {
        d.lifted = true;
        const at = this.draggedAt(this.hover, d.part);
        this.ghost(lotOf(this.current?.lot ?? this.lot), [{ ...d.part, at: [at[0], at[1] + .6, at[2]] }], []);
      } else if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 45 && this.targets[0] && !this.pending) {
        this.place(this.targets[0]); d.x = e.clientX; d.y = e.clientY; d.swept = true;
      }
    }
    e.stopImmediatePropagation();
  }
  private draggedAt(hit: Cell, p: Placement): Cell {
    const snap = this.free ? 1 : 4;
    return [Math.round(hit[0] / snap) * snap, p.at[1], Math.round(hit[2] / snap) * snap];
  }
  private up(e: PointerEvent): void {
    this.touches.delete(e.pointerId);
    if (this.pinch) { this.pinch = 0; this.drag = null; return; }
    const d = this.drag;
    this.drag = null;
    if (!this.here || !d) return;
    if (d.lifted && d.part && this.hover) {
      this.change({ do: 'move', id: d.part.id, at: this.draggedAt(this.hover, d.part), turn: d.part.turn });
      e.stopImmediatePropagation(); return;
    }
    if (!d.orbit && !d.swept && this.editing && (!this.current?.work || this.current.work.agent)) {
      const near = this.nearest(e.clientX, e.clientY);
      if (near) this.place(near);
      else if (this.current) {
        const part = this.pickPart(e.clientX, e.clientY);
        if (part) {
          this.mark = part.id;
          this.send({ action: 'point', plot: this.current.owner, id: this.mark });
          this.draw();
        } else if (this.targets[0]) this.place(this.targets[0]);
      }
    }
    e.stopImmediatePropagation();
  }
  private screen(point: Vector3): [number, number, number] {
    const v = point.project(this.stage.camera);
    return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2, v.z];
  }
  private nearest(x: number, y: number): Placement | undefined {
    let distance = 50, target: Placement | undefined;
    this.buttons.forEach((b, i) => {
      if (b.hidden) return;
      const d = Math.hypot(parseFloat(b.style.left) - x, parseFloat(b.style.top) - y);
      if (d < distance) { target = this.targets[i]; distance = d; }
    });
    return target;
  }
  private sockets(p: HomePlot): Placement[] {
    const patch = this.patch(p);
    if (patch) return [patch];
    const q = this.hover ?? [0, 0, 8], socket = PIECES[this.piece][2];
    const out: Placement[] = [];
    const step = this.free ? 1 : 4;
    const x = Math.round(q[0] / step) * step, z = Math.round(q[2] / step) * step;
    const anchor = p.parts.find(q => q.id === this.mark);
    const top = anchor ? anchor.at[1] + tall(anchor.piece) : 0;
    const tries: Cell[] = [[x, top, z], [x + step, top, z], [x - step, top, z], [x, top, z + step], [x, top, z - step], [x + step, top, z + step]];
    const want = ROOFS.includes(this.piece) || this.piece === 'chimney' ? [...tries.map(([x, , z]): Cell => [x, this.piece === 'chimney' ? 7 : 4, z]), ...tries] : tries;
    for (const at of want) {
      if (out.length >= 6) break;
      const part: Placement = { id: 'chalk', piece: this.piece, at: [...at], turn: this.turn, paint:this.tint };
      if (!this.free && socket === 'edge') part.at[this.turn % 12 === 6 ? 0 : 2] += 2;
      if (applyHomeSteps(p.parts, [{ do: 'place', part }], p.owner).refused.length === 0) out.push(part);
    }
    return out;
  }
  tick(visible: boolean): void {
    this.panel.el.hidden = !visible;
    document.body.classList.toggle('building-home', visible && this.open);
    this.view.visible(visible);
    this.view.cutaway.value = false;
    this.view.chalk.visible = visible && !!this.view.chalk.geometry.attributes.position;
    if (!visible) { this.view.rain(undefined); return; }
    const now = this.paws.clock(), p = this.current, lot = lotOf(p?.lot ?? this.lot);
    this.view.rain(lot, p && !p.work ? this.patch(p) : null);
    this.view.tick(now);
    if (performance.now() > this.noticeUntil) this.panel.notice.textContent = '';
    if (!this.here || !lot) { this.ghost(lot, [], []); return; }
    if (p?.work) {
      const count = workCount(p.work, now), key = p.work.id + ':' + p.work.start + ':' + count;
      if (key !== this.workNote && count) {
        this.workNote = key;
        const step = p.work.steps[count-1];
        if (step.do === 'place') this.landNote(lot,step.part,count);
      }
      if (p.work.agent && this.editing) { const sockets = this.sockets({ ...p, parts: showPlot(p, now) }); this.ghost(lot, sockets, sockets); }
      else this.ghost(lot, [], []);
    } else if (this.offer) {
      this.ghost(lot, this.offer.steps.flatMap(s => s.do === 'place' ? [s.part] : []), []);
    } else if (this.founding) {
      const style = Math.floor((performance.now() - this.preview) / 2350) % STARTERS as Lodge;
      this.ghost(lot, previews[style], []);
    } else if (p && this.editing && !this.drag?.lifted) {
      const sockets = this.sockets(p);
      this.ghost(lot, sockets, sockets);
      const target = sockets[0];
      if (target && Math.abs(target.at[2]) < 7 && !this.patch(p)) {
        this.view.sight.value.copy(homeAt(lot,target.at)).y += .38;
        this.view.cutaway.value = true;
      }
    }
    const pad = this.panel.pad.getBoundingClientRect();
    this.buttons.forEach((b, i) => {
      const part = this.targets[i];
      if (!part) return;
      const [x, y, z] = this.screen(homeAt(lot, [part.at[0], part.at[1] + .3, part.at[2]]));
      b.hidden = z < -1 || z > 1 || x < 25 || x > innerWidth - 25 || y < 25 || y > innerHeight - 25 || x > pad.left-26 && y > pad.top-26;
      b.style.left = x + 'px'; b.style.top = y + 'px';
    });
  }
  private ghost(lot: ReturnType<typeof lotOf>, chalk: Placement[], targets: Placement[]): void {
    const key = JSON.stringify([lot?.id, chalk, targets.length]);
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    this.view.ghost(lot, chalk, this.founding);
    this.targets = targets;
    this.panel.chalk.replaceChildren();
    this.buttons = targets.map(p => {
      const b = this.panel.button('+', () => this.place(p), this.panel.chalk);
      b.setAttribute('aria-label', words.chalk + ' · ' + PIECES[p.piece][0]);
      return b;
    });
  }
  shot(): Shot | null {
    if (!this.open) return null;
    const lot = lotOf(this.current?.lot ?? this.lot);
    if (!lot) return null;
    const phone = this.stage.camera.aspect < .8, plot = this.current;
    const work = plot?.work ?? this.offer;
    const preview = this.founding ? previews[Math.floor((performance.now() - this.preview) / 2350)%STARTERS] : [];
    const parts = work ? [...(plot?.parts ?? []),...work.steps.flatMap(s=>s.do==='place'?[s.part]:[])] : plot?.parts ?? preview;
    const high = Math.max(7,...parts.map(p=>p.at[1]+tall(p.piece))) * .5;
    const wide = Math.max(4,...parts.map(p=>Math.abs(p.at[0])*.5+1));
    const patch = plot && this.editing && this.patch(plot);
    const reach = Math.max(this.zoom,high*1.55,wide*1.88) * (phone ? 1.62 : 1);
    const lift = phone ? this.panel.pad.offsetHeight / innerHeight * reach * .61 : 0;
    const to = homeAt(lot,[0,high*.9-lift*2-(this.editing && !patch ? 1.45 : 0),1]), angle = lot.yaw+this.orbit;
    // Keep the work beside the shelf on a wide screen and above it in portrait.
    if (!phone) {
      const offset = this.panel.pad.offsetWidth / innerHeight * reach * .39;
      to.x += Math.cos(angle)*offset;
      to.z -= Math.sin(angle)*offset;
    }
    const pitch = this.pitch + (patch || this.editing && !work ? .31 : 0) + lift/reach;
    return { to, at: to.clone().add(new Vector3(Math.sin(angle) * reach, pitch * reach, Math.cos(angle) * reach)), hold: 9 };
  }
}
