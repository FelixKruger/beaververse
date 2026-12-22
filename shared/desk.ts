import type { PulseDay, Step } from './pulse.ts';
import type { Ruling, TownSwitches } from './ruling.ts';
import type { Thing } from './thing.ts';

export interface DeskCard {
  id: string; target: 'piece' | 'wish'; title: string; maker: string; because: string;
  stamp: string; thing?: Thing; spot?: string;
}
export interface DeskDecision { ruling: Ruling; title: string; reversible: boolean; result?: { before: { visits: number; rate: number }; after: { visits: number; rate: number } } | null; step?: Step }
export interface DeskState {
  here: number; day: PulseDay; switches: TownSwitches; waiting: DeskCard[]; waitingCount: number;
  reports: { id: string; newest: number; line: string }[];
  decisions: DeskDecision[]; historyBefore: string | null; wishes: { text: string; paws: number; small: boolean; priority: boolean }[];
  words: [string, number][]; standing: number;
  /** Everything on the lake that anybody can visit, reported ones first. */
  lake: { id: string; name: string; maker: string; hidden: boolean; reported: boolean }[];
}
