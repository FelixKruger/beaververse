// Draw the room's inhabitants. Behaviour is shared; interpolation, eyes and feet belong to the browser.
import { Group, Mesh, Vector3 } from 'three';
import { makeFolk } from './body.ts';
import type { FolkBody } from './body.ts';
import { Flocks } from './flock.ts';
import { sliced } from '../engine/slices.ts';
import { tier } from '../engine/quality.ts';
import { rigidPaint } from '../engine/rigid.ts';
import type { Interest } from '../game/interest.ts';
import type { Game } from '../game/game.ts';
import { folkSees } from '../../shared/folk-sight.ts';
import type { FolkView } from '../../shared/folk.ts';
import { FOLK_WORDS as W } from '../../shared/folk-words.ts';

export class FolkDraw {
  readonly group = new Group();
  readonly bodies: FolkBody[] = [];
  views: FolkView[] = [];
  answer: { who: number; text: string; ai: boolean; until: number } | null = null;
  flock!: Flocks;
  private time = 0;
  private swimming = false;
  async build(): Promise<void> {
    const self = this, parts: Mesh[] = [];
    await sliced((function* () {
      for (let i = 0; i < 6; i++) {
        const body = makeFolk(i);
        self.bodies.push(body);
        self.group.add(body.group);
        body.group.traverse(o => { if (o instanceof Mesh) parts.push(o); });
        yield;
      }
      rigidPaint(self.group, parts, 'townsfolk');
      yield;
      self.flock = new Flocks(tier === 'low');
      self.group.add(self.flock.group);
    })());
  }
  receive(views: FolkView[]): void {
    const first = !this.views.length; this.views=views;
    if(first)for(const f of views)this.bodies[f.id]?.group.position.set(...f.at);
  }
  reply(who: number, text: string, ai: boolean): void { this.answer={who,text,ai,until:this.time+9}; }
  tick(dt: number, visible: boolean, player?: {at:Vector3;inWater:boolean}): void {
    if(player?.inWater&&!this.swimming)this.flock?.scatter(player.at.x,player.at.z);
    this.swimming=player?.inWater??false;
    this.time+=dt;this.group.visible=visible;if(!visible)return;
    if(this.answer&&this.answer.until<this.time)this.answer=null;
    for(const f of this.views){const b=this.bodies[f.id];if(!b)continue;const p=b.group.position,dx=f.at[0]-p.x,dz=f.at[2]-p.z,speed=Math.hypot(dx,dz)*4;
      if(Math.hypot(dx,dz)>8)p.set(...f.at);else p.lerp(new Vector3(...f.at),1-Math.exp(-dt*12));
      b.group.rotation.y+=Math.atan2(Math.sin(f.yaw-b.group.rotation.y),Math.cos(f.yaw-b.group.rotation.y))*(1-Math.exp(-dt*8));b.pose(f,this.time,speed);
    }
    this.flock?.tick(dt);
  }
  canSee(f: FolkView, at: Vector3): boolean {
    if(f.job !== 'hide')return true;
    return at.distanceTo(new Vector3(...f.at))<2.5 && folkSees([at.x,at.y+0.8,at.z],[f.at[0],f.at[1]+0.65,f.at[2]]);
  }
  /** They wander, so they give way: whatever you walked up to on purpose keeps the key. A tap on one of them still works. */
  interests(game: Game): Interest[] {
    return this.views.filter(f=>(f.id===2 || f.id===5) && (f.job!=='hide' || this.canSee(f,game.me.at))).map(f=>({id:`folk-${f.id}`,at:this.bodies[f.id]?.group.position??new Vector3(...f.at),r:2.3,kind:'townsfolk',weight:-0.4,
      text:`${W.names[f.id]}, ${W.kinds[f.id]}`,small:f.line,
      choices:f.id===5?[{id:'talk',label:W.talk}]:f.id===2?[{id:'hide',label:W.hide},{id:'tag',label:W.tag},...(f.job==='hide'||f.job==='seek'||f.job==='tag'?[{id:'stop',label:W.stop,quiet:true}]:[])]:[],
      pick:choice=>{if(choice==='talk')game.ui.compose({kind:'folk',title:W.ask,note:W.talkNote,ghosts:[...W.ghosts]});else game.link.send({t:'folk',what:choice as 'hide'|'tag'|'stop'});},
    }));
  }
}
