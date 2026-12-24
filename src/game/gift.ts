import { Vector3 } from 'three';
import { SPOTS } from '../../shared/plan.ts';
import { tooBig } from '../../shared/small.ts';
import { hashString } from '../../shared/noise.ts';
import { bundle, ease } from '../play/bundle.ts';
import { arrive, blank, carveGift, forget, land, motives, notice, reason, unwrap } from '../play/gift-recipes.ts';
import type { Cut, Morning } from '../play/gift-recipes.ts';
import { buildThing } from '../make/build.ts';
import type { Game } from './game.ts';
import { GIFT } from './lines.ts';

const button = (label: string, click: () => void) => {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = click;
  return b;
};

export class Gift {
  private readonly game: Game;
  private record?: Morning;
  private byWillow = false;
  private bag?: ReturnType<typeof bundle>;
  private readonly bank = new Vector3(-1.1,0,9.35);
  private cut?: Cut;
  private age = 0;
  private t = -1;
  private paper = button('',()=>this.open());
  private choices = document.createElement('div');
  private sending?: Cut;
  private resident?: ReturnType<typeof buildThing>;
  private shell?: ReturnType<typeof buildThing>;
  private hatchTime = 0;
  private near = false;
  private readonly perch = new Vector3();
  private readonly leap = new Vector3();
  private readonly packedThings = new WeakMap<Cut, ReturnType<typeof carveGift>>();
  private lastSave = 0;
  private welcomed = false;
  constructor(game: Game) {
    this.game = game;
    this.paper.className = 'gift-tag';
    this.choices.className = 'gift-choices';
    game.taste.noticed = (key, which) => {
      if (this.record && game.taste.on) notice(this.record.visit,key,which);
    };
    const leave = () => { if(this.record && game.taste.on) { this.record.left = Date.now(); game.keep(); } };
    window.addEventListener('pagehide',leave);
    document.addEventListener('visibilitychange',()=>{ if(document.hidden) leave(); });
  }

  welcome() {
    const { myId, save, taste } = this.game;
    if (this.record?.owner === myId) return;
    this.leaveIsland();
    this.hide();
    this.sending = undefined;
    const m = save.morning;
    this.record = save.morning = m?.owner === myId && m.visit?.counts && Array.isArray(m.visit.logs)
      && Array.isArray(m.pocket) && Array.isArray(m.shores) ? m : blank(myId);
    if (taste.on && save.visits > 1) arrive(this.record,Date.now(),save.coat.scarf,Math.floor(Math.random()*1e8),id=>taste.welcome(id));
  }
  privacy(what: string) {
    const g = this.game;
    this.hide();
    if (what !== 'not-me') this.leaveIsland();
    if (what === 'forget-all') this.sending = undefined;
    if (this.record && what !== 'start') this.record = g.save.morning = forget(this.record,what==='forget-all');
  }
  private hide() {
    const b = this.bag;
    if (b) {
      const lamps = this.game.stage.lamps, i = lamps.indexOf(b.lamp);
      if(i>=0) lamps.splice(i,1);
      b.dispose();
    }
    this.bag = this.cut = undefined;
    this.paper.remove();
    this.choices.remove();
    document.body.classList.remove('untying');
    this.t = -1;
    this.age = 0;
  }
  get greeting() { return !!this.bag && this.age<7 && this.game.me.at.distanceTo(this.bank)<5; }
  get revealing() { return !!this.bag && this.t >= 0; }
  get shot() {
    if (!this.bag || !this.revealing) return null;
    const aspect = this.game.stage.camera.aspect, tall = aspect < .8;
    const d = tall ? 3.86 : 2.96, k = ease(this.t,0,3.6);
    return { at: this.bank.clone().add(new Vector3(.48-.75*k,1.55,d-.32*k)),
      to: this.bank.clone().add(new Vector3(0,tall ? .32 : .29,0)), hold: 6 };
  }
  guide(home: Vector3) {
    if (!this.bag || this.age > 10 && !this.revealing) return;
    const target = this.bank.clone().add(new Vector3(-.84,1.39,.08));
    home.lerp(target,ease(this.age,.65,2.25));
    return this.age < .75 || this.t > 2.7 ? 'glad' : this.age < 2 ? 'lead' : 'curious';
  }
  private open() {
    const g = this.game;
    if (this.revealing || !this.record || !this.bag || g.me.inAir || g.me.state !== 'free' || g.me.speed > .6 || !g.taste.on) return;
    const cut = unwrap(this.record,Date.now());
    if (!cut) return;
    this.cut = cut;
    this.t = 0;
    g.keep();
    g.dismiss();
    g.ears.creak(g.p3(this.bank),.34);
    document.body.classList.add('untying');
    this.paper.disabled = true;
  }
  tick(dt: number, free: boolean, who: string) {
    const g = this.game, m = this.record, me = g.me;
    if (!m || !g.taste.on) return;
    if (!document.hidden && Date.now()-this.lastSave > 30000) {
      this.lastSave = m.left = Date.now();
      g.keep();
    }
    if (g.phase === 'isle') { this.hatch(dt); if(this.bag) this.hide(); return; }
    if (g.phase === 'town') {
      const d = Math.hypot(me.at.x-15.6,me.at.z-22.8);
      if(d>5) this.byWillow = false;
      if(!this.byWillow && d<2.3 && !me.inAir) { this.byWillow=true; g.taste.saw('willow'); }
    }
    const cut = this.cut ?? m.parcel;
    if (!cut) return;
    const distance = me.at.distanceTo(this.bank);
    if (!free || g.phase !== 'town' || me.state !== 'free' || me.inAir || me.inWater || me.stump || me.holding !== null ||
        (this.revealing && (me.speed > .6 || distance > 6))) {
      if (this.bag) this.hide();
      return;
    }
    if (!this.bag) {
      if (distance > 13 || !g.town.built || !Object.hasOwn(motives,cut.motif) || !Object.hasOwn(motives,cut.other)) return;
      this.bank.y = g.town.walk.floor(this.bank.x,this.bank.z,.5).y+.17;
      this.bag = bundle(carveGift(cut),this.bank);
      g.stage.scene.add(this.bag.group);
      g.stage.lamps.push(this.bag.lamp);
      this.paper.disabled = false;
      this.paper.hidden = true;
      document.body.append(this.paper);
      if (!this.welcomed) g.ears.companion(g.p3(me.at),'glad');
      this.welcomed = true;
    }
    const bag = this.bag;
    this.age += dt;
    const before = this.t;
    if (before>=0) this.t += dt;
    const t = this.t, crossed = (n:number) => before<n && t>=n;
    bag.group.visible = this.age>.8;
    bag.update(t,dt,g.link.beat,cut.egg);
    if (crossed(.41)) g.ears.ui('tap');
    if (crossed(1.18)) g.ears.ui('ghost');
    if (crossed(2.72)) {
      g.ears.log(cut.pitch ?? 62,g.p3(this.bank),.58);
      bag.view.hear('near',g.link.beat);
    }
    if (crossed(3.87)) this.choose(cut);
    const front = g.screen(this.bank,bag.h*.61);
    const flip = ease(t,3,3.68);
    this.paper.hidden = this.age < 1.4 || !front || (t<0 && (distance>5.6 || me.speed>.6 || front.x<0 || front.x>innerWidth || front.y<0 || front.y>innerHeight));
    if (front) {
      const width = Math.min(innerWidth*.9,490);
      const x = front.x+(innerWidth*.5-front.x)*flip;
      const drop = ease(t,.44,1.58);
      const y = front.y+(innerHeight*(innerHeight<530 ? .56 : innerWidth>700 ? .715 : .66)-front.y)*drop;
      const text = flip>.5 ? reason(cut) : GIFT.for(who)+(t<0 ? ' · '+GIFT.open : '');
      if(this.paper.textContent!==text) this.paper.textContent=text;
      this.paper.style.maxWidth = width+'px';
      const pad = this.paper.offsetWidth/2+10;
      this.paper.style.left = Math.max(pad,Math.min(innerWidth-pad,x))+'px';
      this.paper.style.top = Math.max(48,Math.min(innerHeight-48,y))+'px';
      this.paper.style.transform = 'translate(-50%,-50%) rotate('+(8-flip*11)+'deg) scaleY('+Math.abs(Math.cos(flip*Math.PI))+')';
      this.paper.style.opacity = String(1-.95*ease(t,.44,.94)+.95*ease(t,2.62,3));
    }
  }

  private spot(cut: Cut) {
    const thing = carveGift(cut);
    const preferred = {
      sit:'fire-side', willow:'willow-bank', 'ring-log':'meadow', slap:'meadow', how:'creek-stone',
      'look-close':'footbridge-end', dock:'crest-rail', swim:'root-hollow', 'leave-town':'signpost',
      compose:'workshop-yard', chew:'workshop-yard', steward:'root-hollow', rally:'east-lawn', nook:'big-root',
    }[cut.motif];
    return [...SPOTS].sort((a,b)=>Number(b.id===preferred)-Number(a.id===preferred)).find(s=>!s.hangs && !this.game.things.some(t=>t.spot===s.id) && !tooBig(thing,s.id));
  }
  private choose(cut: Cut) {
    const g = this.game, spot = this.spot(cut);
    const title = document.createElement('strong');
    title.textContent = cut.egg ? GIFT.egg : carveGift(cut).name;
    const carry = () => { this.hide(); g.ui.line(cut.egg ? GIFT.newShore : GIFT.held,6); };
    this.choices.replaceChildren(title);
    if (!cut.egg) {
      this.choices.append(button(GIFT.island,()=>{
        this.hide();
        this.pack(cut);
        g.sailing.ask(g.save.islands.length ? 'list' : 'start');
      }));
      if (spot) this.choices.append(button(GIFT.town,()=>{
        this.hide();
        if (this.spot(cut)?.id !== spot.id) { g.ui.line(GIFT.full,5); return; }
        this.sending = cut;
        g.link.send({ t:'thing',spot:spot.id,thing:carveGift(cut) });
      }));
    }
    this.choices.append(button(cut.egg ? GIFT.take : GIFT.carry,carry));
    document.body.append(this.choices);
  }
  private pack(cut: Cut) {
    const m = this.record!;
    m.pocket = [cut,...m.pocket.filter(c=>c!==cut)];
    this.game.keep();
    this.game.ui.line(GIFT.packed,7);
  }
  get packed() {
    if (!this.game.taste.on) return;
    const cut = this.record?.pocket.find(c=>!c.egg);
    if (!cut) return;
    if (!this.packedThings.has(cut)) this.packedThings.set(cut, carveGift(cut));
    return this.packedThings.get(cut);
  }
  get pocket() { return this.game.taste.on && this.record?.pocket.length ? [{id:'gifts',label:GIFT.pocket}] : []; }
  pockets() {
    const g = this.game, cuts = this.record!.pocket.slice();
    g.putQuestion({id:'pocket',kind:'perch',at:g.me.at,r:1,text:GIFT.pocket,
      choices:cuts.map((c,i)=>({id:String(i),label:carveGift(c).name})),
      pick:id=>{ const c=cuts[Number(id)]; if(c.egg) g.ui.line(GIFT.newShore,6); else this.pack(c); }});
  }
  placed(where: 'town'|'island', ok = true) {
    const m = this.record, c = where==='town' ? this.sending : m?.pocket.find(c=>!c.egg);
    if (where==='town') this.sending=undefined;
    if (!ok || !m || !c) return;
    m.pocket = m.pocket.filter(p=>p!==c);
    m.last = where;
    if (where==='town') this.game.ui.line(GIFT.kept,5);
    this.game.keep();
  }
  land(where: string) {
    const m = this.record, g = this.game;
    if(!m || !g.taste.on) return;
    const id = hashString(where).toString(36), hatch = land(m,id);
    g.keep();
    if(m.nest?.where!==id) return;
    // Seek dry footing beside the path, clear of the arrival sign. Fall back to the landing.
    const forward = new Vector3(Math.sin(g.me.yaw),0,Math.cos(g.me.yaw));
    const right = new Vector3(-forward.z,0,forward.x);
    const footing = (out: Vector3, steps: number[], side: number) => {
      for (const d of steps) {
        out.copy(g.me.at).addScaledVector(forward,d).addScaledVector(right,d ? side : 0);
        out.y = g.sailing.walk.floor(out.x,out.z,g.me.at.y+1).y;
        if ((g.sailing.water(out.x,out.z) ?? -99) < out.y) break;
      }
    };
    footing(this.leap,[2.7,3.6,1.8,0],0);
    footing(this.perch,[2.65,3.6,1.8,0],.88);
    const at = this.leap;
    this.hatchTime = hatch ? 0 : 5;
    this.resident = buildThing(carveGift(m.nest.cut,true));
    this.resident.onNote = midi=>g.ears.log(midi,g.p3(this.perch),.36);
    if(hatch) this.shell = buildThing(carveGift(m.nest.cut));
    for(const v of [this.resident,this.shell]) if(v) {
      v.group.position.copy(at);
      v.group.rotation.y = g.me.yaw+Math.PI;
      g.stage.scene.add(v.group);
    }
  }
  private hatch(dt: number) {
    const v = this.resident, g = this.game;
    if (!v) return;
    this.hatchTime += dt;
    const t = this.hatchTime;
    if(this.shell) {
      this.shell.group.rotation.z = Math.sin(t*15)*.11;
      this.shell.group.scale.setScalar(1-ease(t,1.1,1.65));
      if(t>1.65) {
        this.shell.group.removeFromParent(); this.shell.dispose(); this.shell=undefined;
        g.ui.line(GIFT.hatch,7); g.ears.chord(.5);
      }
    }
    // Spring clear of the shell, then pivot to follow a visitor with its eyes.
    const flight = Math.min(1,Math.max(0,(t-1.28)/.84));
    v.group.scale.setScalar(ease(t,1.28,1.73));
    v.group.position.lerpVectors(this.leap,this.perch,flight);
    v.group.position.y += 3.2*flight*(1-flight);
    const turn = Math.atan2(g.me.at.x-v.group.position.x,g.me.at.z-v.group.position.z)-v.group.rotation.y;
    v.group.rotation.y += Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*4));
    const close = v.group.position.distanceTo(g.me.at)<3;
    if(close && !this.near && t>2.18) { v.hear('near',g.link.beat); v.hear('touch',g.link.beat); }
    this.near = close && t>2.18;
    v.update(dt,g.link.beat);
  }
  leaveIsland() {
    for (const v of [this.resident,this.shell]) if(v) { v.group.removeFromParent(); v.dispose(); }
    this.shell=this.resident=undefined;
    this.near=false;
  }
}
