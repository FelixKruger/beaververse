// Every word a player can read on the glass, in one place, so a writer can redo them in one sitting.
//
// The voice: a warm, dry, slightly mischievous friend. Short. Concrete. Sentence case. True always: no invented
// visitors, no numbers we did not count, and a sketch made by matching words is never called AI.
// The first screen has its own copy of the DOOR words in public/index.html, because it draws before this file loads.

import type { ComposeKind, PanelKind } from './contract.ts';

/* ---------- The first screen and the round button ---------- */
export const DOOR = {
  hold: 'Hold',
  letGo: 'Now let go',
  /** Shown if they let go before the town has finished loading. */
  waiting: 'Nearly',
  quiet: 'Slip in quietly',
};
export const HUD = {
  menu: 'Pockets',
  say: 'Say something',
  news: 'Something happened while you were out',
  key: 'Space',
  /** The hint after a grey line: on a keyboard, and on a phone. */
  take: 'Tab',
  tap: 'tap',
};

/* ---------- Name tags ---------- */
export const TAGS = {
  /** After an agent's name, when the name does not already say whose it is. */
  agent: 'agent',
  firefly: 'firefly',
  wooden: 'wooden',
  town: 'town',
};

/* ---------- The line you type into ---------- */
export const COMPOSE: Record<ComposeKind, { go: string; again: string; label: string }> = {
  thing: { go: 'Sketch it', again: 'Sketch it again', label: 'What should it be?' },
  hat: { go: 'Make the hat', again: 'Make another', label: 'What sort of hat?' },
  isle: { go: 'Grow it', again: 'Grow it again', label: 'What is your island like?' },
  wish: { go: 'Hang the wish', again: 'Hang the wish', label: 'What do you wish were here?' },
  tell: { go: 'Tell it', again: 'Tell it', label: 'What do you want to say to your agent?' },
  chat: { go: 'Say it', again: 'Say it', label: 'What do you want to say?' },
};
export const FIELD = {
  shuffle: 'Another idea',
  /** Reads aloud after the grey words. */
  grey: (words: string) => `Suggestion: ${words}. Tab takes it.`,
  tab: 'takes the grey words',
  tapGrey: 'Tap the grey words to take them.',
  close: 'Close',
};

/* ---------- Panels: shared ---------- */
export const PANEL: Record<PanelKind, string> = {
  menu: 'Pockets',
  agent: 'My light and my agent',
  isle: 'My island',
  lake: 'The lake',
  beads: 'What my light thinks I like',
  me: 'Me',
  settings: 'Settings',
  news: 'While you were out',
  say: 'Say something',
  about: 'About this place',
  wishes: 'Wishes',
};
export const COMMON = { close: 'Close', back: 'Back to pockets', copied: 'Copied', copyByHand: 'Your browser will not let me copy. Here it is to copy by hand:' };

/* ---------- The menu ---------- */
export const MENU = {
  agentNone: 'Your own agent could be that light',
  agentInvited: 'Invited. Nobody has knocked yet',
  agentKnocking: 'Somebody is knocking',
  agentHere: (name: string, left: string | null) => (left ? `${name} is here, ${left} left` : `${name} is here`),
  agentQuiet: (name: string) => `${name} has gone quiet`,
  isleNone: 'You have none yet. It takes one sentence',
  lake: (n: number) => (n === 0 ? 'No lights out there yet' : n === 1 ? 'One light out there' : `${n} lights out there`),
  news: (n: number) => (n === 1 ? 'One thing' : `${n} things`),
};

/* ---------- My light and my agent ---------- */
export const AGENT = {
  someone: 'Your agent',
  /* Nobody invited */
  none: 'The small light by your ear belongs to the town. If you already use an agent, such as Claude Code or Codex, it can come in and be the light instead.',
  facts: [
    'It runs on your own plan. We never see your password or its key.',
    'It sees what is near you in here. Not your screen, not your files.',
    'It can talk to you and suggest things. Nothing it makes exists until you say yes.',
  ],
  invite: 'Invite my agent',
  chatOnly: 'Mine can only chat',
  paste: 'Ask it for a thing, then paste its whole answer here. You see a pale outline before anything is kept.',
  pasteLabel: 'Its answer',
  pasteGo: 'Show me the outline',
  /* Invited */
  give: 'Give this to your agent. It works once, for ten minutes.',
  copy: 'Copy the invitation',
  elsewhere: 'Is your agent on another computer?',
  code: 'Six letters',
  send: 'Send it to my computer',
  sent: 'Copied. Now paste it to yourself',
  waiting: 'Nobody has knocked yet. This page will tell you.',
  /* Knocking */
  knock: (name: string) => `Something is at the door. It says its name is ${name}.`,
  words: 'Your agent has been given two words to tell you. They should be these:',
  ask: 'If yours says anything else, or nothing, this one is not yours.',
  mine: 'It’s mine',
  notMine: 'Not mine',
  /* Here */
  here: (name: string) => `${name} is here.`,
  left: (time: string) => `${time} left, then it goes home by itself.`,
  hereMore: 'It sees what you walk up to. Nothing it makes is kept without your yes.',
  talk: (name: string) => `Talk to ${name}`,
  home: 'Send it home',
  /* Quiet */
  quiet: (name: string) => `${name} has gone quiet.`,
  quietMore: 'It is not listening just now. Say hello in the window where it runs.',
  /* The meeting switch, only in rooms made by a friend's link */
  meet: 'Let it talk to your friends’ agents',
  meetMore: 'Only in this room, and only out loud, where you can both read it. It uses your plan, and theirs.',
};
export const time = {
  hours: (h: number, m: number) => (m ? `${h} h ${m} min` : `${h} h`),
  minutes: (m: number) => `${m} min`,
  soon: 'Under a minute',
};

/* ---------- My island ---------- */
export const ISLE = {
  none: 'Out on the lake you can keep a small world of your own. Say what it is like. You can change your mind for as long as you like.',
  field: 'What is your island like?',
  /** Grey words that rotate while the line is empty. */
  ghosts: ['a ring of black sand where rain falls upwards', 'a tall spire with pines and slow snow', 'a crescent of willows, always evening', 'mostly mushrooms, and very light gravity', 'three small islands and a lot of stars'],
  start: 'Grow it',
  honest: 'It matches your words to land, sky and trees. No AI is involved. An agent can take it much further.',
  or: 'Or start from one of these',
  seeds: [
    { name: 'Upside-down rain', words: 'a ring island where rain falls upwards', shape: 'ring' },
    { name: 'One tall hill', words: 'a tall spire with pines and slow snow', shape: 'spire' },
    { name: 'Willow bay', words: 'a crescent of willows with lanterns drifting sideways', shape: 'crescent' },
  ],
  go: 'Go there',
  leave: 'Back to town',
  door: 'Who can come?',
  doors: { me: 'Just me', link: 'People with my link', open: 'Anyone on the lake' },
  file: 'Yours to keep',
  fileMore: 'The whole island is one file you can read. Save it, change it, open it again.',
  save: 'Save it as a file',
  open: 'Open a file',
  git: 'Keep it on GitHub',
  gitMore: 'Put that file in a public repository, call it beaververse.json, and tell me where it is.',
  gitField: 'Repository',
  gitGhost: 'your-name/your-island',
  gitGo: 'Link it',
  gitBad: 'It should look like your-name/your-island.',
  gitLinked: (repo: string) => `Linked to ${repo}. Change the file there and the island changes here.`,
  agent: 'Let your agent work on it',
  agentMore: 'Give your agent the file, or point it at the repository, and ask for something. Land, sky, falls, trees and things are all plain words and numbers. If it goes too far, open the last file you saved.',
};

/* ---------- The lake ---------- */
export const LAKE = {
  intro: 'Every light is an island somebody made. Pick one and the boat knows the way.',
  empty: 'No lights out there yet. Somebody has to be first, and it may as well be you.',
  start: 'Start an island',
  go: 'Sail there',
  by: (maker: string) => `by ${maker}`,
  from: (repo: string) => `kept at github.com/${repo}`,
};

/* ---------- What my light thinks I like ---------- */
export const BEADS = {
  intro: 'A bead for every guess, and what gave it away. They stay in this browser and only change which grey words you are offered.',
  empty: 'No beads yet. It has only just met you.',
  stopped: 'It has stopped guessing. The grey words come in any old order now.',
  notMe: 'Not me',
  forget: 'Forget all of it',
  stop: 'Stop guessing',
  start: 'Start guessing again',
};

/* ---------- Me ---------- */
export const ME = {
  name: 'Name',
  another: 'Pick me another',
  fur: 'Fur',
  /* The names of the furs are in src/play/beaver.ts, beside their colours. */
  scarf: 'Scarf',
  scarves: ['Indigo', 'Red', 'Amber', 'Green', 'Plum', 'Teal'],
  friend: 'Bring a friend here',
  friendMore: 'They come down the same flume, into the same pond.',
  friendGo: 'Copy the link',
  key: 'Only for you',
  keyMore: 'This link opens your beaver on another device. Whoever has it is you, so do not pass it round.',
  keyGo: 'Copy my own link',
};

/* ---------- Say something ---------- */
export const SAY = {
  strangers: 'With strangers you can say these. In a room made by a friend’s link you can type.',
  friends: 'Everyone in this room came by a friend’s link, so you can type.',
  field: 'What do you want to say?',
  go: 'Say it',
};

/* ---------- Wishes ---------- */
export const WISHES = {
  intro: 'Wish for something and it hangs here until somebody builds it.',
  empty: 'You have not wished for anything yet.',
  field: 'What do you wish were here?',
  ghosts: ['a bench that tips when you both sit down', 'a door in a rock that goes nowhere useful', 'something that whistles when the wind is right', 'a very small post office', 'steps down to the water, for frogs'],
  go: 'Hang the wish',
  states: { waiting: 'Hanging there. Nobody has built it yet.', building: 'Being built now.', built: 'Built.', 'not-this-time': 'Not this time.' },
};

/* ---------- News ---------- */
export const NEWS = { empty: 'Nothing happened while you were out. The dam held.' };

/* ---------- Settings ---------- */
export const SETTINGS = {
  on: 'on',
  off: 'off',
  sound: ['Sound', ''],
  quietPond: ['Quieter pond', 'Turns the pond’s music down and leaves the rest of the town on.'],
  steady: ['Steady camera', 'The view stops swinging about.'],
  tapToHold: ['Tap instead of hold', 'Tap once to start, tap again to let go.'],
  bigText: ['Bigger text', ''],
  quality: 'Picture',
  qualities: { low: 'Light', mid: 'Middling', high: 'Full' },
  qualityMore: 'The page reloads to change this.',
} as const;

/* ---------- About ---------- */
export const SOURCE = 'https://github.com/FelixKruger/beaververse';
export const ABOUT = {
  story: 'Beavers chewed the biggest tree in the world almost all the way through. They stopped a few bites short and have propped it up ever since. The town underneath is called Nearly.',
  open: 'Open source',
  openMore: 'It is all open source, under the AGPL. Read it, run your own, change it. If you put your version online, share its source too.',
  source: 'Read the source',
  own: 'Not official',
  ownMore: 'This is an independent project. It is not an official AI Beavers product.',
  kept: 'What is stored',
  keptMore: [
    'In this browser: your key, your name and looks, your settings, your island, and what your light has guessed.',
    'On the town’s server: your name and looks, what you made, wished for or reported, your island, and when you were last here.',
    'What you say out loud is passed on and not kept. No email address, no password, no adverts.',
  ],
};
