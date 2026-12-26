import type { Step } from '../../shared/pulse.ts';
import { CHAT } from '../ui/words.ts';
import type { Choice, TownSwitches } from '../../shared/ruling.ts';
import { SOURCE } from '../ui/words.ts';

export const titles = {
  waiting: 'Waiting for you', done: 'Done without you', activity: 'What people do',
  wants: 'What they want', together: 'What everybody is building', lake: 'On the lake', learned: 'What it learned', loop: 'How the town works', switches: 'Switches',
};
export const words = {
  empty: 'The deck is clear. The dam is holding.',
  quiet: 'The town is quiet.',
  noDone: 'The Architect has not changed anything yet.',
  noVisits: 'The way in is quiet today.',
  noWishes: 'No wishes on the tree yet.', onlyYou: 'Only you can read this',
  noWords: 'No new words have stuck yet.',
  noChanges: 'Nothing has changed yet.',
  short: 'Too few visits to say',
  yes: 'Yes', no: 'Not this time', back: 'Take it back', undo: 'Undo',
  isleReported: 'Reported by two beavers, hidden until you look', isleHidden: 'Off the lake', offLake: 'Take off the lake', putBack: 'Put it back',
  hideBeaver: 'Hide for a day', dismiss: 'Dismiss',
  changed: 'Saved. Ten seconds to undo.',
  restored: 'Put back how it was.',
  unavailable: 'The desk could not answer. Try again.',
  picture: 'Drawing the piece…', noPicture: 'Could not draw this piece here.',
  map: 'Town map. Amber light shows where people spent time. Rings show where they left.',
  loopBack: '↶ Count again',
  stayed: 'Spent time', left: 'Left here', more: 'Earlier decisions', older: 'Load older decisions',
  signIn: 'Open the desk', key: 'Owner key', signOut: 'Sign out everywhere',
  configured: 'Enter the owner key to open the desk.', setup: 'Set OWNER_KEY to at least 24 characters on the town server.',
  demo: 'See the example', draft: 'Yes, open issue',
  making: (name: string) => `Making ${name}`, tally: (have: number, need: number, makers: number) => `${have} of ${need}${have ? `, by ${makers} ${makers === 1 ? 'beaver' : 'beavers'}` : ''}`,
  youPicked: 'Because whoever looks after the town picked it.', picksNext: 'The Architect uses shared wishes and what stands in town to pick the next one.', paused: 'The Architect is off. You can still pick the next one.', change: 'Pick something else', wantIt: (n: number) => ` · ${n} want it`,
  by: (name: string) => `Made by ${name}`,
  wished: (name: string) => `Wished by ${name}`,
  today: (here: number, visits: number, returning: number) =>
    !here && !visits ? 'The town is quiet.' : `${here ? `${here} ${here === 1 ? 'beaver is' : 'beavers are'} here` : 'Nobody is here'}, and ${visits} came today${returning ? `, including ${returning} returning` : ''}.`,
  paws: (n: number, priority: boolean) => `${n ? `${n} more ${n === 1 ? 'wants' : 'want'} it` : 'New'}${priority ? ' · First in line' : ''}`,
};
/** The reason was written to whoever made it. On the desk somebody else is reading. */
export const toOwner = (because: string): string => because.replace(/^Because you /, 'Because they ').replace(/\byour\b/g, 'their');
export const switchLabels: Record<keyof TownSwitches, string> = {
  chat: CHAT.title, architect: 'The Architect decides small things', doors: 'Doors open to strangers', pulse: 'Help the town learn',
};
export const choices: Record<Choice, string> = { yes: 'Let in', no: 'Held back', ask: 'Waiting', small: 'Small wish', bigger: 'Bigger wish', restore: 'Taken back' };
export const steps: Partial<Record<Step, string>> = {
  came: 'Came', 'reached-pond': 'Reached the pond', 'first-slap': 'Slapped', 'first-jump': 'Jumped',
  'chewed-log': 'Chewed a log', 'set-log': 'Set a log', 'hung-wish': 'Hung a wish', 'made-thing': 'Made a thing',
};
export const dropWords = (before: Step, after: Step, n: number): string => `Biggest gap is from “${steps[before]}” to “${steps[after]}” (${n} fewer).`;
const ideas: Partial<Record<Step, string>> = {
  'reached-pond': 'Make the path from the landing to the pond easier to read.',
  'first-slap': 'Put a clear tail-slap cue at the first stump.',
  'first-jump': 'Give the first hop a place to land.',
  'chewed-log': 'Move the first chewable log closer to the pond.',
  'set-log': 'Mark the first open gap from the log pile.',
};
export function suggestion(step: Step): { title: string; link: string } | null {
  const title = ideas[step];
  if (!title) return null;
  return { title, link: `${SOURCE}/issues/new?${new URLSearchParams({ title, body: `Fewer beavers get to “${steps[step]}” than to the step before it. Try one small change, then compare the next seven full days with the seven before.` })}` };
}
