// A few quests put something of their own on the stage: a stump that is slapped from below, a swarm, a table on a creek. One small class each, and each
// only speaks up about its own place. The rules are in shared/quest-visits.ts.
import type { Vector3 } from 'three';
import type { Interest } from '../game/interest.ts';
import type { Shot } from '../play/eye.ts';
import type { GripLook } from '../ui/grip.ts';
import type { Meter } from '../ui/banner.ts';
import type { Quest, Step } from '../../shared/quest.ts';
import type { Oops, QuestNews } from '../../shared/quest-room.ts';
import type { Mode } from '../../shared/protocol.ts';
import type { QuestPlay } from './play.ts';
import type { Air, Stand } from './scenery.ts';
import { Below } from './below.ts';
import { LongLog } from './long-log.ts';
import { Bees, Echo, Ice, Moose, Race, Seesaw, Snore } from './small-acts.ts';

export interface Act {
  stands?(): Stand[];
  interests?(): Interest[];
  before?(dt: number, axis: { x: number; y: number }): void;
  tick?(dt: number, time: number, air: Air): void;
  shot?(tall: boolean): Shot | null;
  button?(): GripLook | null;
  press?(): boolean;
  jump?(): boolean;
  mode?(): Mode | null;
  /** The body is its own for now, and nothing else is on offer. */
  readonly busy?: boolean;
  slapped?(hold: number): void;
  meter?(quest: Quest, step: Step, near: boolean): Meter | null;
  /** Where somebody is, if they are not where the valley thinks. */
  where?(who: string): Vector3 | null;
  happened?(quest: Quest, news: Extract<QuestNews, { k: 'now' }>): void;
  scene?(what: string, at: number, name: string): void;
  oops?(what: Oops, id: string): boolean;
}
export const ACTS: (new (play: QuestPlay) => Act)[] = [Below, LongLog, Race, Moose, Ice, Echo, Snore, Bees, Seesaw];
