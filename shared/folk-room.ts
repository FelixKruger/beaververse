// Ephemeral folk state belongs to a room, not the town's lasting history.
import { bellAt } from './bell.ts';
import { FolkSim } from './folk.ts';
import type { FolkPerson } from './folk.ts';
import type { Block } from './folk-nav.ts';
import { distance } from './folk-nav.ts';
import { cleanQuestion, LEADS, talkContext, writtenAnswer } from './folk-talk.ts';
import type { Exchange, TalkBrain } from './folk-talk.ts';
import { FOLK_WORDS as W } from './folk-words.ts';
import { SPOTS } from './plan.ts';
import type { P3 } from './plan.ts';
import type { ToYou, TownThing } from './protocol.ts';
import { hasBadWords, hasLink } from './words.ts';

const isNight = (now: number): boolean => (now % 2400000) / 2400000 > 0.4;
interface FolkHost {
  people(): FolkPerson[];
  things(owner: string): TownThing[];
  logs(): number;
  maker(by: string): string;
  send(owner: string, message: ToYou): void;
  all(message: ToYou): void;
  brain?: TalkBrain;
}
export class FolkRoom {
  readonly sim = new FolkSim();
  private host: FolkHost;
  private last = 0;
  private sent = 0;
  private gameKey = '';
  private memory = new Map<string, string>();
  /** The last few things said, for this visit only. */
  private said = new Map<string, Exchange[]>();
  private pace = new Map<string, number>();
  private pending = new Set<string>();
  private visits = new Map<string, object>();
  private dares = new Map<string, { at: P3; start: number }>();
  private blocks: Block[] = [];
  private blockKey = '';
  private chatUntil = 0;
  private swimming = new Set<string>();
  constructor(host: FolkHost) { this.host = host; }
  join(owner: string): void { this.visits.set(owner, {}); this.host.send(owner, { t: 'folk', folk: this.sim.views() }); }
  leave(owner: string): void { this.visits.delete(owner); this.memory.delete(owner); this.said.delete(owner); this.pace.delete(owner); this.dares.delete(owner); this.sim.leave(owner); }
  private tell(owner: string, text: string, ai = false, who = 5): void { this.host.send(owner, { t: 'folk-answer', who, text, ai }); }
  async handle(owner: string, what: unknown, text: unknown, now: number): Promise<void> {
    const person = this.host.people().find(p => p.id === owner); if (!person) return;
    if (what === 'stop') { this.sim.stop(owner); return; }
    if (what === 'hide' || what === 'tag') { this.tell(owner, this.sim.start(owner, what, this.sim.time, this.host.people(), this.blocks), false, 2); return; }
    if (what !== 'talk') return;
    if (distance(person.at, this.sim.folk[5]!.at) > 3.5) { this.tell(owner, W.away); return; }
    const q = cleanQuestion(text); if (!q) { this.tell(owner, W.refused); return; }
    if (this.pending.has(owner) || now - (this.pace.get(owner) ?? -Infinity) < 3000) { this.tell(owner, W.pace); return; }
    this.pace.set(owner, now);
    const remembered = /^remember\s+(.{1,80})$/i.exec(q)?.[1];
    if (remembered) { this.memory.set(owner, remembered); this.tell(owner, W.remember); return; }
    const spot = SPOTS.find(s => distance(s.at, person.at) < 4), thing = spot && this.host.things(owner).find(t => t.spot === spot.id);
    const beside = thing ? { name: thing.thing.name, maker: this.host.maker(thing.by) } : null;
    const context = talkContext(q, { logs: this.host.logs(), beside, memory: this.memory.get(owner) ?? null, beavers: this.host.people().length, night: isNight(now), before: this.said.get(owner) ?? [] }), visit = this.visits.get(owner);
    this.pending.add(owner); this.chatUntil = this.sim.time + 4;
    try {
      const answer = await (this.host.brain?.(owner, context) ?? Promise.resolve(writtenAnswer(context)));
      if (visit !== this.visits.get(owner)) return;
      if (hasBadWords(answer.text) || hasLink(answer.text)) { this.tell(owner, W.refused); return; }
      this.tell(owner, answer.text, answer.ai);
      if (!context.care) this.said.set(owner, [...(this.said.get(owner) ?? []), { q, a: answer.text }].slice(-2));
      if (!context.actions.includes(answer.action)) return;
      if (answer.action in LEADS) this.sim.lead(owner, this.blocks, LEADS[answer.action as keyof typeof LEADS]);
      if (answer.action === 'still-minute') this.dares.set(owner, { at: person.at.slice() as P3, start: this.sim.time });
    } finally { this.pending.delete(owner); }
  }
  tick(now: number): void {
    const people = this.host.people();
    if (!people.length) { this.last = now; return; }
    if (now - this.last < 100) return;
    this.last = now - ((now-this.last)%100);
    const things = this.host.things(''), key = things.map(t => t.id).join(',');
    if (key !== this.blockKey) {
      this.blockKey = key;
      this.blocks = things.flatMap(t => { const s = SPOTS.find(s => s.id === t.spot); return s && !s.hangs ? [{ x: s.at[0], y: s.at[1], z: s.at[2], r: s.size / 2 }] : []; });
    }
    const swimming=new Set(people.filter(p=>p.mode==='swim').map(p=>p.id));
    for(const p of people)if(swimming.has(p.id)&&!this.swimming.has(p.id))this.sim.fright(p.at[0],p.at[2],true);
    this.swimming=swimming;
    this.sim.step(people, this.blocks, isNight(now), bellAt(now).active);
    for (const [owner, dare] of this.dares) {
      const p = people.find(p => p.id === owner);
      if (!p || distance(p.at, dare.at) > 0.18 || !['stand', 'sit'].includes(p.mode)) { this.dares.delete(owner); if (p) this.tell(owner, W.stillLost); }
      else if (this.sim.time - dare.start >= 60) { this.dares.delete(owner); this.tell(owner, W.stillWon); }
    }
    const game = this.sim.game, gameKey = game ? `${game.owner}:${game.phase}` : '';
    if (game && gameKey !== this.gameKey) {
      this.gameKey = gameKey;
      if (game.phase === 'seek' && game.kind === 'hide') this.tell(game.owner, W.seeking, false, 2);
      if (game.phase === 'won') this.tell(game.owner, game.kind === 'hide' ? W.found : W.tagWon, false, 2);
      if (game.phase === 'lost') this.tell(game.owner, game.kind === 'hide' ? W.timeout : W.tagLost, false, 2);
    }
    if (now - this.sent >= 250) { this.sent = now; const folk = this.sim.views(); if (this.chatUntil > this.sim.time) folk[5]!.line = W.jobs.chat; this.host.all({ t: 'folk', folk }); }
  }
}
