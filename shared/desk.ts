import type { PulseDay, Step } from './pulse.ts';
import type { Ruling, TownSwitches } from './ruling.ts';
import type { Thing } from './thing.ts';

export interface DeskCard {
  id: string; target: 'piece' | 'wish'; title: string; maker: string; because: string;
  stamp: string; thing?: Thing; spot?: string;
}
export interface DeskDecision { ruling: Ruling; title: string; reversible: boolean; result?: { before: { visits: number; rate: number }; after: { visits: number; rate: number } } | null; step?: Step }
export interface ChatCard { id: string; stamp: string; samples: import('./chat.ts').ChatLine[][] }
export interface DeskState {
  chat: { written: number; refused: number; cards: ChatCard[] };
  here: number; day: PulseDay; switches: TownSwitches; waiting: DeskCard[]; waitingCount: number;
  reports: { id: string; newest: number; line: string }[];
  homes?: { id: string; name: string; rev: number; reports: number; floors: { y: number; plan: string }[] }[];
  decisions: DeskDecision[]; historyBefore: string | null; /** Every wish still waiting in the open town. `own` ones were not offered to other visitors. */
  wishes: { text: string; paws: number; small: boolean; priority: boolean; own?: boolean }[];
  words: [string, number][]; standing: number;
  /** What the whole town is making now, why, and what it has finished. */
  together: { theme: string; have: number; makers: number; because: string; owner: boolean; finished: { theme: string; makers: number; at: number }[]; wanted: Record<string, number> } | null;
  /** Everything on the lake that anybody can visit, reported ones first. */
  lake: { id: string; name: string; maker: string; hidden: boolean; reported: boolean }[];
}
