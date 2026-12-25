// Who made what, and how. Everything somebody made carries its maker's name, and on request it takes itself apart and builds itself
// again while you watch. Then it is your turn. Nothing here is invented: it is all read from the thing itself.
import { Vector3 } from 'three';
import { SPOTS } from '../../shared/plan.ts';
import type { TownThing } from '../../shared/protocol.ts';
import { explainThing } from '../../shared/explain.ts';
import { buildThing } from '../make/build.ts';
import type { ThingView as View } from '../make/build.ts';
import type { Tag } from '../ui/contract.ts';
import { MAKERS as W } from '../ui/words.ts';
import { ago } from './ago.ts';
import type { Game } from './game.ts';
import type { Interest } from './interest.ts';
import { MakersRoad } from './makers-road.ts';

/** Something that stands in the world, for the list and for the walk. */
export interface MadeByOthers { id: string; name: string; maker: string; mine: boolean; when: string; what: string; where: string; at: number }

const spotOf = (id: string) => SPOTS.find((s) => s.id === id);
/** Seconds: it falls apart, it goes back together, and it stands there for a moment. */
const APART = 0.9, REST = 1.1;

export class Makers {
  private readonly g: Game;
  private show: { t: number; long: number; view: View; real: View; thing: TownThing; said: number } | null = null;
  private turn: { until: number; at: Vector3 } | null = null;
  private walked = new Set<string>();
  constructor(game: Game) { this.g = game; this.road = new MakersRoad(game); }

  readonly road: MakersRoad;
  private all(): { view: View; thing: TownThing }[] { return [...this.g.making.standing(), ...this.road.standing()]; }
  get watching(): boolean { return this.show !== null; }
  private name(t: TownThing): string { return t.by === this.g.myId ? W.you : t.maker ?? W.unknown; }

  /** Everything standing in town, the newest first. */
  list(): MadeByOthers[] {
    const now = Date.now();
    return this.all().map(({ thing: t }) => ({
      id: t.id, name: t.thing.name, maker: this.name(t), mine: t.by === this.g.myId, when: t.at ? ago(t.at, now) : '', at: t.at, where: 'spot:' + t.spot,
      what: t.rings.length > 1 ? W.changed(t.rings.length) : W.pieces(t.thing.parts.length),
    })).sort((a, b) => Number(a.mine) - Number(b.mine) || b.at - a.at);
  }

  /** Go and stand in front of it, and let it show how it was made. */
  visit(id: string): void {
    const q = this.all().find((s) => s.thing.id === id);
    if (!q) return;
    const road = q.thing.spot.startsWith('road:') ? this.road.before(q.thing.spot) : null;
    if (road) { this.g.me.place(...road.at, road.yaw); this.g.eye.yaw = road.yaw; this.g.eye.cut(); } else this.g.contributions.act('go', 'spot:' + q.thing.spot);
    this.g.cues.at(this.g.link.beat + 1, () => this.watch(id));
  }
  /** The next one I have not looked at yet, for whoever wants to be shown round. */
  next(): MadeByOthers | null { const all = this.list().filter((m) => !m.mine); return all.find((m) => !this.walked.has(m.id)) ?? all[0] ?? null; }

  watch(id: string): void {
    const q = this.all().find((s) => s.thing.id === id);
    if (!q || this.show) return;
    const n = q.thing.thing.parts.length;
    this.walked.add(id); this.turn = null;
    this.show = { t: 0, long: Math.min(9, 3.2 + n * 0.22), view: buildThing(q.thing.thing, { ghost: true }), real: q.view, thing: q.thing, said: 0 };
    const { view: chalk, real } = this.show; chalk.group.position.copy(real.group.position); chalk.group.rotation.copy(real.group.rotation); chalk.fill(0.98); this.g.stage.scene.add(chalk.group); real.group.visible = false;
    this.g.dismiss(); this.g.taste.saw('look-close'); this.g.done('saw-made');
    this.g.ears.ui('open');
    // From where you stand, close enough to see one piece after the other.
    const at = q.view.group.position, me = this.g.me.at, d = new Vector3(me.x - at.x, 0, me.z - at.z); if (d.length() < 0.5) d.set(0, 0, 1); d.normalize();
    const side = new Vector3(d.z, 0, -d.x), hang = spotOf(q.thing.spot)?.hangs, mid = at.y + (hang ? -0.45 : 0.75);
    this.g.look([at.x + d.x * 3.1 + side.x * 1.3, mid + 0.85, at.z + d.z * 3.1 + side.z * 1.3], [at.x, mid, at.z], APART + this.show.long + REST);
  }

  tick(dt: number): void {
    this.road.tick(dt, this.g.link.beat);
    const s = this.show;
    if (this.turn && (this.turn.until < this.g.clock || this.turn.at.distanceTo(this.g.me.at) > 9)) this.turn = null;
    if (!s) return;
    s.t += dt;
    const k = (s.t - APART) / s.long, { thing: t } = s, say = (n: number, text: string) => { if (s.said < n) { s.said = n; this.g.ui.line(text, 6); } };
    s.view.fill(Math.min(0.98, s.t < APART ? 1 - s.t / APART : k)); s.view.update(dt, this.g.link.beat);
    say(1, W.madeBy(t.thing.name, this.name(t), t.at ? ago(t.at, Date.now()) : ''));
    if (k > 0.34) say(2, W.howMade(t.thing.parts.length, new Set(t.thing.parts.map((p) => p.s)).size));
    if (k > 0.72) say(3, !t.at ? W.fileHow : t.rings.length > 1 ? W.then(t.rings.length - 1) : explainThing(t.thing));
    // Every piece lands with a small knock.
    const n = Math.floor(Math.max(0, k) * t.thing.parts.length); if (n > this.heard && k < 1) this.g.ears.log(57 + ((n * 5) % 24), this.g.p3(s.view.group.position), 0.16); this.heard = n;
    if (s.t < APART + s.long + REST) return;
    s.real.group.visible = true; s.view.group.removeFromParent(); s.view.dispose(); this.show = null; this.heard = 0;
    this.turn = { until: this.g.clock + 26, at: this.g.me.at.clone() };
    this.g.done('knows-how');
  }
  private heard = 0;

  /** After watching: the same thing, by you. */
  card(): Interest | null {
    if (!this.turn) return null;
    const free = this.g.contributions.data.empty[0], another = this.next();
    return {
      id: 'your-turn', kind: 'spot', at: this.turn.at.clone(), r: 9, weight: 4, text: W.yourTurn, small: W.yourTurnSmall,
      choices: [...(free ? [{ id: 'make', label: W.make }] : []), { id: 'agent', label: W.withAi }, ...(another && !this.walked.has(another.id) ? [{ id: 'more', label: W.another, quiet: true }] : [])],
      pick: (c) => { this.turn = null; if (c === 'make') this.g.contributions.act('thing'); if (c === 'agent') this.g.open('agent'); if (c === 'more' && another) this.visit(another.id); },
    };
  }

  /** Close by, a thing wears its maker's name, so that nobody has to ask whether somebody made it. */
  tags(add: (id: string, at: Vector3, up: number, name: string, kind: Tag['kind']) => void): void {
    if (this.show) return;
    const near = this.all().map((q) => ({ q, d: q.view.group.position.distanceTo(this.g.me.at) })).filter((e) => e.d < 11).sort((a, b) => a.d - b.d).slice(0, 3);
    for (const { q } of near) { const s = spotOf(q.thing.spot); add('made-' + q.thing.id, q.view.group.position, s?.hangs ? 0.15 : 0.35 + (s?.size ?? 1.6) * 0.75, W.tag(q.thing.thing.name, this.name(q.thing)), 'person'); }
  }
}
