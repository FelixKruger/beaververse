// Home rows are independent of the town snapshot. Only a viewer of a row receives its plots.
import { LOTS } from './far-places.ts';
import { HOME, applyHomeSteps, homeFields, integer, letters, readCell, readHomeStep, sameCell, showPlot, workCount } from './home.ts';
import type { Cell, HomePiece, HomePlot, HomeStep, HomeWork } from './home.ts';
import { LODGES, starter } from './home-starters.ts';
import type { Lodge } from './home-starters.ts';
import { hasBadWords, hasLink, readLine } from './words.ts';

export type HomeAction =
  | { action: 'open'; row?: number; visit?: string }
  | { action: 'starter'; style: Lodge }
  | { action: 'edit'; plot: string; base: number; steps: HomeStep[] }
  | { action: 'undo' | 'redo' | 'stop' | 'take-back'; plot: string }
  | { action: 'answer'; id: string; yes: boolean }
  | { action: 'friend'; plot: string; friend: string; yes: boolean; visitOnly?: boolean }
  | { action: 'friend-back'; plot: string; friend: string }
  | { action: 'gap'; plot: string; at: Cell | null }
  | { action: 'fill' | 'gift'; plot: string; step: HomeStep }
  | { action: 'knock' | 'report' | 'copy'; plot: string }
  | { action: 'point'; plot: string; id: string | null };
export interface HomeCard { lot: string; owner: string }
export interface HomeOffer { id: string; name: string; steps: HomeStep[]; plot: string }
export type HomeNotice =
  | { t: 'home-row'; row: number; rows: number; plots: HomePlot[]; lot: string; yours: string | null; cards: HomeCard[]; canEdit: string[]; visit?: string }
  | { t: 'home-plot'; row: number; owner: string; plot: HomePlot | null; mayEdit: boolean; rows: number }
  | { t: 'home-offer'; offer: HomeOffer | null }
  | { t: 'home-line'; text: string };
interface Rows {
  privateGet?(key: string): string | null;
  privateSet?(key: string, value: string | null): void;
  privateBatch?(rows: [string, string | null][]): void;
}
interface Report { by: string; household: string; oldEnough: boolean }
interface Difference { id: string; before?: HomePiece; after?: HomePiece }
interface Version { back: number; by: string; changes: Difference[]; job?: string }
interface Record {
  plot: HomePlot;
  history: number;
  redo: number[];
  friends: { id: string; until: number }[];
  reports: Report[];
  reviewed: 'yes' | 'no' | 'waiting';
  lastJob?: { id: string; changes: Difference[] };
  copiedFrom?: string;
  jobs?: { day: number; count: number };
}
interface Watching { row: number; hidden: ReadonlySet<string>; send: (m: HomeNotice) => void }
interface Waiting extends HomeOffer { agent: string; rev: number; until: number }
const plotKey = (who: string) => 'homes:plot:' + who;
const rowKey = (n: number) => 'homes:row:' + n;
const versionKey = (who: string, rev: number) => 'homes:version:' + who + ':' + rev;
const day = 86_400_000;

function changes(before: readonly HomePiece[], after: readonly HomePiece[]): Difference[] {
  const a = new Map(before.map(p => [p.id, p])), b = new Map(after.map(p => [p.id, p]));
  return [...new Set([...a.keys(), ...b.keys()])].flatMap(id => {
    const old = a.get(id), next = b.get(id);
    return JSON.stringify(old) === JSON.stringify(next) ? [] : [{ id, before: old, after: next }];
  });
}
function restore(parts: readonly HomePiece[], diff: readonly Difference[], forward: boolean): HomePiece[] {
  const out = new Map(parts.map(p => [p.id, p]));
  for (const d of diff) {
    const p = forward ? d.after : d.before;
    if (p) out.set(d.id, p); else out.delete(d.id);
  }
  return [...out.values()];
}
function cleanLabel(raw: unknown): string | null {
  const line = readLine(raw, 84);
  return line && !hasBadWords(line) && !hasLink(line) ? line : null;
}
const hasId = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9-]{1,42}$/.test(v);

export class Homes {
  private readonly rows: Rows;
  private readonly watchers = new Map<string, Watching>();
  private readonly pending = new Map<string, Waiting>();
  private readonly running = new Set<string>();
  private readonly points = new Map<string, string>();
  private readonly lending = new Map<string, Set<string>>();
  constructor(rows: Rows) { this.rows = rows; }
  private get<T>(key: string): T | null {
    const text = this.rows.privateGet?.(key);
    return text ? JSON.parse(text) as T : null;
  }
  private save(entries: [string, unknown][]): void {
    const rows = entries.map(([k, v]): [string, string | null] => [k, v === null ? null : JSON.stringify(v)]);
    if (this.rows.privateBatch) this.rows.privateBatch(rows);
    else if (this.rows.privateSet) for (const [key, value] of rows) this.rows.privateSet(key, value);
    else throw new Error('This town cannot keep a home.');
  }
  private count(): number { return this.get<number>('homes:rows') ?? 1; }
  private cards(row: number): HomeCard[] { return this.get<HomeCard[]>(rowKey(row)) ?? []; }
  private record(id: string): Record | null { return this.get<Record>(plotKey(id)); }
  private remember(id: string, now: number): void {
    if (this.get<number>('homes:since:' + id) === null) this.save([['homes:since:' + id, now]]);
  }
  known(id: string, now: number): void { this.remember(id, now); }
  own(id: string): HomePlot | null { return this.record(id)?.plot ?? null; }
  archive(id: string): unknown {
    const r = this.record(id);
    if (!r) return null;
    const versions = Array.from({ length: r.plot.rev }, (_, i) => this.get<Version>(versionKey(id, i + 1))).filter(Boolean);
    return { ...r.plot, versions, friends: r.friends };
  }
  private mayEdit(r: Record, id: string, now: number): boolean {
    return r.plot.owner === id || !!this.lending.get(r.plot.owner)?.has(id) || r.friends.some(f => f.id === id && f.until > now);
  }
  private visible(r: Record, viewer: string, hidden: ReadonlySet<string>, now: number): HomePlot {
    const privateView = this.mayEdit(r, viewer, now), mine = viewer === r.plot.owner;
    const byAddress = new Set(r.reports.filter(q => q.oldEnough).map(q => q.household));
    if (!mine && (hidden.has(r.plot.owner) || r.reports.some(q => q.by === viewer) || (!privateView && (r.reviewed !== 'yes' || byAddress.size >= 3)))) {
      return { owner: r.plot.owner, row: r.plot.row, lot: r.plot.lot, name: '', rev: r.plot.rev, parts: [], hedge: true };
    }
    return r.plot;
  }
  private free(row: number): string {
    const busy = new Set(this.cards(row).map(c => c.lot));
    const first = LOTS.find(l => busy.has(l.id));
    return (first && LOTS.find(l => !busy.has(l.id) && l.green === first.green) || LOTS.find(l => l.id === 'g1-6' && !busy.has(l.id)) || LOTS.find(l => !busy.has(l.id)))?.id ?? '';
  }
  /** Rows open at 18 claims. Existing residents can still be visited in any row. */
  private openRow(): number {
    for (let row = 0; row < this.count(); row++) if (this.cards(row).length < 18) return row;
    return this.count();
  }
  view(id: string, hidden: ReadonlySet<string>, send: Watching['send'], now: number, action: { row?: unknown; visit?: unknown } = {}): void {
    const mine = this.own(id), visit = hasId(action.visit) ? this.own(action.visit) : null;
    const row = visit?.row ?? (integer(action.row, 0, this.count() - 1) ? action.row : mine?.row ?? this.openRow());
    this.watchers.set(id, { row, hidden, send });
    const cards = this.cards(row), records = cards.map(c => this.record(c.owner)).filter((r): r is Record => r !== null);
    send({ t: 'home-row', row, rows: Math.max(this.count(), row + 1), yours: mine?.lot ?? null, lot: visit?.lot ?? (mine?.row === row ? mine.lot : this.free(row)),
      ...(visit ? { visit: visit.owner } : {}), cards, plots: records.map(r => this.visible(r, id, hidden, now)),
      canEdit: records.filter(r => this.mayEdit(r, id, now)).map(r => r.plot.owner) });
    if (mine) {
      const r = this.record(id);
      if (r && (r.reviewed === 'no' || new Set(r.reports.filter(q => q.oldEnough).map(q => q.household)).size >= 3)) {
        send({ t: 'home-line', text: r.reviewed === 'no' ? 'The desk put up a hedge. You and your invited friends can still see the lodge.' : 'Strangers see a hedge while the desk looks at reports about your lodge.' });
      }
    }
    const offer = this.pending.get(id);
    if (offer && offer.until >= now) send({ t: 'home-offer', offer: this.offerCard(offer) });
  }
  private offerCard(o: Waiting): HomeOffer { return { id: o.id, name: o.name, steps: o.steps, plot: o.plot }; }
  private announce(r: Record, now: number): void {
    for (const [owner, w] of this.watchers) if (w.row === r.plot.row) {
      w.send({ t: 'home-plot', row: w.row, owner: r.plot.owner, plot: this.visible(r, owner, w.hidden, now),
        mayEdit: this.mayEdit(r, owner, now), rows: this.count() });
    }
  }
  private line(id: string, text: string): void { this.watchers.get(id)?.send({ t: 'home-line', text }); }
  private put(r: Record, now: number, extra: [string, unknown][] = []): void {
    this.save([[plotKey(r.plot.owner), r], ...extra]);
    this.announce(r, now);
  }
  private newRecord(owner: string, name: string, row: number, lot: string): Record {
    return { plot: { owner, name, row, lot, rev: 0, parts: [] }, history: 0, redo: [], friends: [], reports: [], reviewed: 'yes' };
  }
  claim(owner: string, name: string, style: Lodge, now: number): string | null {
    if (this.own(owner)) return 'You already have land here.';
    const shown = this.watchers.get(owner)?.row;
    const row = shown !== undefined && this.cards(shown).length < LOTS.length ? shown : this.openRow(), lot = this.free(row);
    if (!lot) return 'The next row is still opening.';
    const r = this.newRecord(owner, name, row, lot), steps = starter(style);
    r.plot.work = { id: 'starter-v2-' + style, name: 'Your first lodge', steps, start: now, every: 6000 / steps.length };
    const w = this.watchers.get(owner);
    if (w) w.row = row;
    this.put(r, now, [[rowKey(row), [...this.cards(row), { lot, owner }]], ['homes:rows', Math.max(this.count(), row + 1)]]);
    this.running.add(owner);
    return null;
  }
  private commit(r: Record, parts: HomePiece[], by: string, now: number, job?: string): void {
    const diff = changes(r.plot.parts, parts), back = r.history;
    r.plot.rev++;
    r.history = r.plot.rev;
    r.redo = [];
    if (job) {
      const joined = new Map((r.lastJob?.id === job ? r.lastJob.changes : []).map(d => [d.id, d]));
      for (const d of diff) {
        const prior = joined.get(d.id);
        joined.set(d.id, prior ? { ...prior, after: d.after } : d);
      }
      r.lastJob = { id: job, changes: [...joined.values()] };
    }
    r.plot.parts = parts;
    this.put(r, now, [[versionKey(r.plot.owner, r.plot.rev), { back, by, changes: diff, job } satisfies Version]]);
  }
  private settle(r: Record, now: number, stop: boolean): void {
    const w = r.plot.work;
    if (!w || (!stop && workCount(w, now) < w.steps.length)) return;
    const parts = showPlot(r.plot, now);
    delete r.plot.work;
    this.running.delete(r.plot.owner);
    this.commit(r, parts, r.plot.owner, now, w.agent ? w.id : undefined);
  }
  tick(now: number): void {
    for (const owner of this.running) {
      const r = this.record(owner);
      if (r?.plot.work) this.settle(r, now, false); else this.running.delete(owner);
    }
    for (const [id, o] of this.pending) if (o.until <= now) { this.pending.delete(id); this.watchers.get(id)?.send({ t: 'home-offer', offer: null }); }
  }
  refresh(owner: string, now: number): void {
    const r = this.record(owner);
    if (r?.plot.work) { this.settle(r, now, false); if (r.plot.work) this.running.add(owner); }
  }
  close(owner: string, now: number): void {
    this.watchers.delete(owner);
    this.points.delete(owner);
    this.lending.delete(owner);
    for (const [plot, guests] of this.lending) if (guests.delete(owner)) {
      if (!guests.size) this.lending.delete(plot);
      const r = this.record(plot);
      if (r) this.announce(r, now);
    }
    this.cancel(owner, undefined, now);
  }
  cancel(owner: string, agent: string | undefined, now: number): void {
    const o = this.pending.get(owner);
    if (o && (agent === undefined || o.agent === agent)) { this.pending.delete(owner); this.watchers.get(owner)?.send({ t: 'home-offer', offer: null }); }
    const r = this.record(owner);
    if (r?.plot.work?.agent && (agent === undefined || r.plot.work.agent === agent)) this.settle(r, now, true);
  }
  plan(owner: string, agent: string, raw: unknown, now: number) {
    const r = this.record(owner), steps = Array.isArray(raw) && raw.length > 0 && raw.length <= HOME.job ? raw.map(readHomeStep) : [];
    if (!r) return { why: 'Your person needs a plot first.' } as const;
    if (r.plot.work) { this.settle(r, now, false); if (r.plot.work) return { why: 'Wait for the current lodge to go up.' } as const; }
    if (!steps.length || steps.some(s => !s)) return { why: 'Give 1 to 60 valid steps from the catalogue.' } as const;
    const ready = steps as HomeStep[];
    const checked = applyHomeSteps(r.plot.parts, ready, owner, agent);
    return { ready, fits: ready.length - checked.refused.length, refused: checked.refused, rev: r.plot.rev } as const;
  }
  ask(owner: string, agent: string, raw: unknown, label: unknown, id: string, now: number) {
    const plan = this.plan(owner, agent, raw, now), name = cleanLabel(label), w = this.watchers.get(owner), r = this.record(owner);
    if (!r || !w || w.row !== r.plot.row) return { why: 'Ask your person to open their own home first.' };
    if (!name) return { why: 'Give the job a short name.' };
    if ('why' in plan) return { why: plan.why };
    if (plan.refused.length) return { why: 'Some steps do not fit.', refused: plan.refused };
    if (this.pending.has(owner)) return { why: 'Your person already has a plan to answer.' };
    if (r.jobs?.day === Math.floor(now / day) && r.jobs.count >= 20) return { why: 'The woodpile has carried enough jobs today.' };
    const o = { id, name, plot: owner, steps: plan.ready, rev: plan.rev, until: now + 120_000, agent };
    this.pending.set(owner, o);
    w.send({ t: 'home-offer', offer: this.offerCard(o) });
    return { id, waiting: true };
  }
  private answer(owner: string, id: unknown, yes: unknown, now: number): string | null {
    const o = this.pending.get(owner), r = this.record(owner), w = this.watchers.get(owner);
    if (!r || !w || !o || o.id !== id || o.until <= now || typeof yes !== 'boolean') return 'That plan is gone.';
    this.pending.delete(owner);
    w.send({ t: 'home-offer', offer: null });
    if (!yes) return null;
    if (r.plot.work || r.plot.rev !== o.rev || w.row !== r.plot.row) return 'The plot changed. Ask for fresh chalk.';
    const today = Math.floor(now / day);
    r.jobs = { day: today, count: 1 + (r.jobs?.day === today ? r.jobs.count : 0) };
    r.plot.work = { id: o.id, name: o.name, steps: o.steps, agent: o.agent, start: now, every: HOME.stepMs };
    this.put(r, now);
    this.running.add(owner);
    return null;
  }
  fact(owner: string, now: number) {
    const p = this.own(owner);
    if (!p) return null;
    const parts = showPlot(p, now);
    const ground: Cell[] = [];
    for (let x = -14; x <= 14; x += 4) for (let z = -14; z <= 14; z += 4) {
      const at: Cell = [x, 0, z];
      if (!parts.some(q => sameCell(q.at, at))) ground.push(at);
    }
    const above = parts.filter(q => q.at[1] + 2 < HOME.height).map(q => q.id);
    return { sockets: { ground, above }, row: p.row, lot: p.lot, rev: p.rev, parts: parts.map(({ by, agent, job, ...part }) => ({ ...part, origin: agent ? 'companion' : by === owner ? 'owner' : 'friend' })), floors: letters(parts), left: HOME.pieces - parts.length, pointing: this.points.get(owner) ?? null, job: p.work ? { id: p.work.id, standing: workCount(p.work, now), total: p.work.steps.length } : null };
  }
  private undo(r: Record, action: 'undo' | 'redo' | 'take-back', now: number): string | null {
    this.settle(r, now, true);
    if (action === 'take-back') {
      if (!r.lastJob) return 'There is no AI job to take back.';
      const v = r.lastJob;
      const current = new Map(r.plot.parts.map(p => [p.id, p]));
      const matching = v.changes.filter(d => JSON.stringify(current.get(d.id)) === JSON.stringify(d.after));
      const candidate = restore(r.plot.parts, matching, false);
      delete r.lastJob;
      // A later paw addition is always left exactly as it stands.
      this.commit(r, candidate, r.plot.owner, now);
      return null;
    }
    const rev = action === 'redo' ? r.redo.at(-1) : r.history;
    const v = rev && this.get<Version>(versionKey(r.plot.owner, rev));
    if (!rev || !v) return 'There is nothing to take back.';
    r.plot.parts = restore(r.plot.parts, v.changes, action === 'redo');
    r.plot.rev++;
    if (action === 'redo') { r.redo.pop(); r.history = rev; }
    else { r.redo.push(rev); r.history = v.back; }
    this.put(r, now);
    return null;
  }
  act(owner: string, name: string, raw: unknown, now: number, household: string): string | null {
    const m = homeFields(raw), id = m.plot;
    if (m.action === 'starter' && integer(m.style, 0, LODGES.length - 1)) { this.remember(owner, now); return this.claim(owner, name, m.style as Lodge, now); }
    if (m.action === 'answer') return this.answer(owner, m.id, m.yes, now);
    if (!hasId(id)) return 'Choose a plot.';
    const r = this.record(id), w = this.watchers.get(owner);
    if (!r || !w || r.plot.row !== w.row) return 'Open the row where that lodge stands.';
    const mine = id === owner, allowed = this.mayEdit(r, owner, now);
    const visitor = !allowed && this.visible(r, owner, w.hidden, now).hedge !== true;
    if (m.action === 'edit') {
      if (!allowed) return 'Only the owner and friends they invite can build here.';
      this.settle(r, now, false);
      if (m.base !== r.plot.rev) { this.announce(r, now); return 'Something changed. Look at the new piece and try again.'; }
      const steps = Array.isArray(m.steps) && m.steps.length <= 12 ? m.steps.map(readHomeStep) : [];
      if (!steps.length || steps.some(s => !s)) return 'Give one to twelve valid paw steps.';
      const work = r.plot.work;
      const at = work ? workCount(work, now) : 0;
      const laid = work ? showPlot(r.plot, now) : r.plot.parts;
      const edit = applyHomeSteps(laid, steps as HomeStep[], owner);
      if (edit.refused.length) return edit.refused[0]!.why;
      if (work) this.settle(r, now, true);
      this.commit(r, edit.parts, owner, now);
      if (work?.agent && at < work.steps.length) {
        const left = work.steps.slice(at);
        const valid = applyHomeSteps(r.plot.parts, left, id, work.agent).refused.map(q => q.step);
        r.plot.work = { ...work, steps: left.filter((_, i) => !valid.includes(i + 1)), start: work.start + at * work.every };
        if (r.plot.work.steps.length) this.running.add(id); else delete r.plot.work;
        this.put(r, now);
      }
      return null;
    }
    if (m.action === 'point') {
      if (!allowed) return 'Open your own plot to point with your AI.';
      if (m.id === null) this.points.delete(owner);
      else if (showPlot(r.plot, now).some(p => p.id === m.id)) this.points.set(owner, String(m.id));
      return null;
    }
    if (m.action === 'undo' || m.action === 'redo' || m.action === 'take-back' || m.action === 'stop') {
      if (!mine) return 'The owner can wind the lodge back.';
      if (m.action === 'stop') { this.settle(r, now, true); return null; }
      return this.undo(r, m.action, now);
    }
    if (m.action === 'friend') {
      if (!mine || !hasId(m.friend) || m.friend === owner || typeof m.yes !== 'boolean') return 'The owner chooses who may build.';
      const friend = m.friend;
      r.friends = r.friends.filter(f => f.id !== friend && f.until > now);
      if (m.yes && r.friends.length >= 24) return 'There are enough paws on this plot.';
      const guests = this.lending.get(id) ?? new Set<string>();
      guests.delete(friend);
      if (m.yes && m.visitOnly === true && this.watchers.has(friend)) { guests.add(friend); this.lending.set(id, guests); }
      else if (m.yes && m.visitOnly !== true) r.friends.push({ id: friend, until: Number.MAX_SAFE_INTEGER });
      else if (m.yes) return 'That beaver has stepped out.';
      this.put(r, now); return null;
    }
    if (m.action === 'friend-back') {
      if (!mine || !hasId(m.friend)) return 'The owner can take back a friend’s work.';
      this.settle(r, now, true);
      let rev = r.history, parts = r.plot.parts;
      while (rev) {
        const v = this.get<Version>(versionKey(id, rev));
        if (!v) break;
        if (v.by === m.friend) parts = restore(parts, v.changes.filter(d => JSON.stringify(parts.find(p => p.id === d.id)) === JSON.stringify(d.after)), false);
        rev = v.back;
      }
      this.commit(r, parts, owner, now);
      return null;
    }
    if (m.action === 'gap') {
      const at = readCell(m.at);
      if (!mine || (m.at !== null && !at)) return 'The owner can mark one gap.';
      r.plot.gap = at ?? undefined; this.put(r, now); return null;
    }
    if (m.action === 'fill' || m.action === 'gift') {
      if (!visitor && !allowed) return 'This lodge is behind a hedge.';
      const step = readHomeStep(m.step);
      if (!step || step.do !== 'place' || step.part.piece === 'ornament') return 'Pick one piece from the shelf.';
      if (m.action === 'gift') {
        if (r.plot.present) return 'There is already a gift on the step.';
        r.plot.present = { ...step.part, by: owner, at: [3, 0, 10], turn: 0 };
        this.put(r, now); this.line(id, 'Someone left a present on your step.'); return null;
      }
      if (!r.plot.gap || !sameCell(step.part.at, r.plot.gap) || r.plot.work) return 'The owner has left no open gap for that.';
      const placed = applyHomeSteps(r.plot.parts, [step], owner);
      if (placed.refused.length) return placed.refused[0]!.why;
      delete r.plot.gap; this.commit(r, placed.parts, owner, now); return null;
    }
    if (m.action === 'knock') { if (!visitor && !allowed) return 'This lodge is behind a hedge.'; this.line(id, 'Someone knocked on your door.'); return null; }
    if (m.action === 'copy') {
      if (!visitor || this.own(owner)) return 'You need a free plot for this copy.';
      const row = this.openRow(), lot = this.free(row);
      const copy = this.newRecord(owner, name, row, lot);
      copy.plot.parts = r.plot.parts.filter(p => p.piece !== 'ornament').map(p => ({ id: p.id, piece: p.piece, at: p.at, turn: p.turn, paint: p.paint, by: owner }));
      copy.plot.from = r.plot.name;
      copy.copiedFrom = r.plot.owner;
      w.row = row;
      this.put(copy, now, [[rowKey(row), [...this.cards(row), { lot, owner }]], ['homes:rows', Math.max(this.count(), row + 1)]]);
      return null;
    }
    if (m.action === 'report' && !mine) {
      const since = this.get<number>('homes:since:' + owner);
      if (!r.reports.some(q => q.by === owner)) {
        if (r.reports.length >= 256) return 'The desk already has this lodge to look at.';
        r.reports.push({ by: owner, household, oldEnough: !!household && since !== null && now - since >= day });
        this.put(r, now);
        if (new Set(r.reports.filter(q => q.oldEnough).map(q => q.household)).size === 3) this.line(id, 'A few neighbours reported your lodge. Strangers see a hedge while the desk looks.');
      }
      return null;
    }
    return 'Choose something you can do here.';
  }
  review(now: number): { plot: HomePlot; reports: number }[] {
    const out: { plot: HomePlot; reports: number }[] = [];
    for (let row = 0; row < this.count(); row++) for (const { owner } of this.cards(row)) {
      const r = this.record(owner);
      if (r && (r.reports.length || r.reviewed === 'waiting')) out.push({ plot: { ...r.plot, parts: showPlot(r.plot, now) }, reports: r.reports.length });
    }
    return out;
  }
  rule(id: string, yes: boolean, now: number): boolean {
    const r = this.record(id);
    if (!r) return false;
    r.reports = [];
    r.reviewed = yes ? 'yes' : 'no';
    this.put(r, now);
    return true;
  }
  forget(id: string, now: number): void {
    this.close(id, now);
    const entries: [string, unknown][] = [['homes:since:' + id, null], [plotKey(id), null]];
    const restore = (p: HomePiece | undefined, owner: string) => p?.by === id ? { ...p, by: owner, agent: undefined, job: undefined } : p;
    const changed: Record[] = [];
    for (let row = 0; row < this.count(); row++) {
      const cards = this.cards(row);
      if (cards.some(c => c.owner === id)) entries.push([rowKey(row), cards.filter(c => c.owner !== id)]);
      for (const c of cards) {
        const r = this.record(c.owner);
        if (!r) continue;
        for (let rev = 1; rev <= r.plot.rev; rev++) {
          const key = versionKey(c.owner, rev);
          if (c.owner === id) { entries.push([key, null]); continue; }
          const v = this.get<Version>(key);
          if (!v || (v.by !== id && !v.changes.some(d => d.before?.by === id || d.after?.by === id))) continue;
          if (v.by === id) v.by = c.owner;
          v.changes = v.changes.map(d => ({ ...d, before: restore(d.before, c.owner), after: restore(d.after, c.owner) }));
          entries.push([key, v]);
        }
        if (c.owner === id) continue;
        const before = JSON.stringify(r);
        r.reports = r.reports.filter(q => q.by !== id);
        r.friends = r.friends.filter(f => f.id !== id);
        r.plot.parts = r.plot.parts.map(p => restore(p, c.owner)!);
        if (r.plot.present?.by === id) delete r.plot.present;
        if (r.copiedFrom === id) { delete r.copiedFrom; delete r.plot.from; }
        if (r.lastJob) r.lastJob.changes = r.lastJob.changes.map(d => ({ ...d, before: restore(d.before, c.owner), after: restore(d.after, c.owner) }));
        if (before !== JSON.stringify(r)) { entries.push([plotKey(c.owner), r]); changed.push(r); }
      }
    }
    this.save(entries);
    for (const r of changed) this.announce(r, now);
    for (const w of this.watchers.values()) w.send({ t: 'home-plot', row: w.row, owner: id, plot: null, mayEdit: false, rows: this.count() });
  }
}
