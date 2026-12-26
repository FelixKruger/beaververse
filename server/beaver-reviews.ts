import { DAY } from '../shared/pulse.ts';
import type { Store } from '../shared/room.ts';

export interface BeaverReport { at: number; by: string; id: string; room: string | null }
export type ReadBeaverReports = (store: Store) => readonly BeaverReport[];
interface Decision { seen: number; at: number; until: number; because: string }
const ROW = 'desk:beaver-reviews';
export const beaverReportLine = (count: number): string => `${count === 2 ? 'Two' : count} beavers asked you to look at somebody.`;

export function reportCards(reports: readonly BeaverReport[], after: Readonly<Record<string, Decision>>, now: number) {
  const found = new Map<string, { peers: Set<string>; newest: number }>();
  for (const r of reports) {
    if (r.by === r.id || r.at <= (after[r.id]?.seen ?? 0) || r.at < now - 14 * DAY || (r.room !== null && !/^town(-\d+)?$/.test(r.room))) continue;
    const tally = found.get(r.id) ?? { peers: new Set(), newest: 0 };
    tally.peers.add(r.by); tally.newest = Math.max(tally.newest, r.at); found.set(r.id, tally);
  }
  return [...found].flatMap(([id, x]) => x.peers.size < 2 ? [] : [{ id, newest: x.newest, line: beaverReportLine(x.peers.size) }]).sort((a, b) => a.newest - b.newest);
}

export class BeaverReviews {
  private readonly store: Store;
  private readonly read: ReadBeaverReports;
  private readonly now: () => number;
  private decisions: Record<string, Decision>;
  constructor(store: Store, read: ReadBeaverReports = () => [], now = Date.now) {
    this.store = store; this.read = read; this.now = now;
    this.decisions = JSON.parse(store.privateGet?.(ROW) ?? '{}');
  }
  waiting() { return reportCards(this.read(this.store), this.decisions, this.now()); }
  hidden(id: string): boolean { return (this.decisions[id]?.until ?? 0) > this.now(); }
  decide(id: string, newest: number, hide: boolean): boolean {
    const card = this.waiting().find(x => x.id === id && x.newest === newest);
    if (!card) return false;
    const at = this.now(), decisions = Object.fromEntries(Object.entries(this.decisions).filter(([, r]) => r.at >= at - 15 * DAY));
    if (Object.keys(decisions).length >= 512 && !Object.hasOwn(decisions, id)) return false;
    decisions[id] = { seen: newest, at, until: hide ? at + DAY : 0, because: 'Because you asked the owner to look.' };
    this.save(decisions);
    return true;
  }
  forget(id: string): void {
    if (!Object.hasOwn(this.decisions, id)) return;
    const decisions = { ...this.decisions }; delete decisions[id]; this.save(decisions);
  }
  private save(decisions: Record<string, Decision>): void {
    this.store.privateSet?.(ROW, JSON.stringify(decisions)); this.decisions = decisions;
  }
}
