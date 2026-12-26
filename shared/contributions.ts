import type { World } from './room.ts';
import type { Wish } from './protocol.ts';

export type MadeState = Wish['state'] | 'standing' | 'replaced' | 'removed' | 'rim' | 'raised' | 'island';
export interface Made { id: string; label: string; state: MadeState; at: number; where: string; note?: string; /** Until when you may take it back yourself. */ until?: number }

export function madeBy(w: World, by: string, standing: (spot: string) => string | null): Made[] {
  const parts: Made[] = Object.values(w.pieces).flat().filter(p => p.by === by).map(p => ({
    id: p.id, label: p.thing.name, at: p.at, where: 'spot:' + p.spot,
    state: w.verdicts[p.id] === 'hidden' || w.verdicts[p.id] === 'undone' ? 'removed'
      : p.state === 'waiting' ? 'waiting' : standing(p.spot) === p.id ? 'standing' : 'replaced',
  }));
  const logs: Made[] = [...w.rim.map(l => ({ l, state: 'rim' as const })), ...w.bands.flatMap(b => b.logs.map(l => ({ l, state: 'raised' as const })))]
    .filter(({ l }) => l.by === by).map(({ l, state }) => ({ id: l.id, label: '', state, at: l.at, where: state === 'rim' ? 'log:' + l.slot : 'tree' }));
  const wishes: Made[] = w.wishes.filter(q => q.by === by).map(q => ({
    id: q.id, label: q.text, at: q.at, state: q.state, where: q.spot && q.state === 'built' ? 'spot:' + q.spot : 'wishes', ...(q.note ? { note: q.note } : {}),
  }));
  const islands: Made[] = Object.entries(w.isles).filter(([key, i]) => (i.by ?? key) === by)
    .map(([, i]) => ({ id: i.id, label: i.isle.name, at: i.at, state: 'island', where: 'isle:' + i.id }));
  const linked = w.links[by];
  if (linked && !islands.some(i => i.id === linked.id)) islands.push({ id: linked.id, label: linked.repo.split('/')[1]!, at: linked.at, state: 'island', where: 'isle:' + linked.id });
  return [...parts, ...logs, ...wishes, ...islands].sort((a, b) => b.at - a.at);
}
