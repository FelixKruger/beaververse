import { GIFT } from '../game/lines.ts';

// Every word a player can read on the glass, in one place, so a writer can redo them in one sitting.
//
// The voice: a warm, dry, slightly mischievous friend. Short. Concrete. Sentence case. True always: no invented
// visitors, no numbers we did not count, and a sketch made by matching words is never called AI.
// The first screen has its own copy of the DOOR words in public/index.html, because it draws before this file loads.

import type { ComposeKind, PanelKind } from './contract.ts';
export const EARTH = {
  shape: 'Shape the land', teach: 'Hold to dig. A spring will follow the cut.',
  dig: 'Dig', pile: 'Pile', smooth: 'Smooth', log: 'Dam', spring: 'Spring', pull: 'Pull', damHint: 'Tap a dam to let the water go.',
  undo: 'Undo', done: 'Done', size: 'Paw size', camera: 'Drag the right edge to look, or right-drag with a mouse.',
};

export const NOTEBOOK = {
  log: (slot:number,note:string) => `Set log ${slot}. It plays ${note}.`, thing: (name: string) => `Made "${name}".`, isle: (name: string) => `Started an island: ${name}.`,
  flop: (height: number, cards: readonly string[]) => `Flopped from ${height} metres. Bramble ${cards[0]}, Old Plonk ${cards[1]}, the frog ${cards[2]}.`,
  title: 'Notebook', more: 'Private notes, with room for tomorrow.', search: 'Find a note', new: 'New note', name: 'Note title', text: 'Your words', save: 'Keep note', edit: 'Edit', read: 'Read', remove: 'Delete note', undo: 'Undo last change', empty: 'Nothing written yet.', links: 'Links here', export: 'Download my notebook', import: 'Import a folder', allow: 'Let my AI read and write notes', permission: 'Asked once. Off means off. What it writes carries its name and can be undone.', by: (name: string) => `Written by ${name}`, kept: 'Kept here', pending: 'Saved on this device. Will sync when the town is back.', failed: 'Could not save that change. Your words are still here.',
  forget: 'Forget me in this town', forgetMore: 'Download what you want to keep first. This removes your name, looks, key, islands, wishes, notebook, AIs and news. It cannot be undone.', archive: 'Download my creations', take: 'Remove my town creations too', confirm: 'Forget me for good', cancel: 'Keep me here', forgotten: 'You have left Nearly. Close this tab when you are ready.', untitled: 'A new note', pick: 'Open a note, or start one.',
};

/* ---------- The first screen and the round button ---------- */
export const DOOR = {
  title: 'Nearly',
  subtitle: 'The town under a tree that beavers almost chewed through.',
  promise: 'People and their AIs build it together. You can too.',
  hold: 'Loading',
  letGo: 'Let go',
  /** Pressed before the town was ready. It goes by itself. */
  waiting: 'Almost ready',
  quiet: 'Skip the ride',
};
export const HUD = {
  picture: 'Take a picture', pictureKey: 'Take a picture (P)',
  menu: 'Pockets',
  people: 'People',
  say: 'Say something',
  news: 'There is news about what you made',
  key: 'F',
  /** The hint after a grey line: on a keyboard, and on a phone. */
  take: 'Tab',
  tap: 'tap',
};

/** Shown all the time when a link has led to a town somebody else runs. */
export const ELSEWHERE = (host: string) => `This town is run by ${host}`;

/* ---------- Name tags ---------- */
export const TAGS = {
  /** After an AI's name, when the name does not already say so. */
  agent: 'AI',
  firefly: 'town light',
  wooden: 'wooden',
  town: 'town',
};

/* ---------- The line you type into ---------- */
export const COMPOSE: Record<ComposeKind, { go: string; again: string; label: string }> = {
  folk: { go: 'Ask', again: 'Ask another', label: 'A question for Tansy' },
  alter: { go: 'Ask for it', again: 'Ask for it', label: 'What should be different?' },
  thing: { go: 'Sketch it', again: 'Try these words', label: 'What should go here?' },
  hat: { go: 'Make the hat', again: 'Try these words', label: 'What sort of hat?' },
  isle: { go: 'Build it', again: 'Change it', label: 'What is your island like?' },
  wish: { go: 'Hang the wish', again: 'Hang the wish', label: 'What do you wish were here?' },
  tell: { go: 'Send', again: 'Send', label: 'What do you want to say to your AI?' },
  chat: { go: 'Say it', again: 'Say it', label: 'What do you want to say?' },
};
export const FIELD = { colour: 'Colour',
  shuffle: 'Another idea',
  /** Reads aloud after the grey words. */
  grey: (words: string) => `Suggestion: ${words}. Press Tab to use it.`,
  tab: 'uses the grey text',
  tapGrey: 'Tap the grey text to use it.',
  close: 'Close',
};

/* ---------- Panels: shared ---------- */
export const PANEL: Record<PanelKind, string> = {
  build: 'What people made here',
  invite: 'Invite a friend',
  people: 'People',
  menu: 'Pockets',
  agent: 'Bring your AI',
  isle: 'My islands',
  lake: 'The lake',
  beads: 'My light’s guesses',
  me: 'My name and looks',
  settings: 'Settings',
  news: 'News for you',
  say: 'Say something',
  about: 'About Nearly',
  wishes: 'Wishes',
  notebook: 'Notebook',
  journal: 'Valley book',
  map: 'Valley map',
};
/** Who made what, and how it is done. Only what is true: every word here is about something that really stands there. */
export const MAKERS = {
  you: 'you', unknown: 'somebody who gave no name',
  tag: (name: string, by: string) => `${name} · made by ${by}`,
  watch: 'See how it was made', goWatch: 'Show me',
  board: 'What people made here.', boardSmall: 'Go and see it, watch how it was built, and add something of your own. No account needed.',
  lead: 'Anybody can add to this world, alone or with their own AI. Go to anything here and watch how it was built.',
  onlyUs: 'So far these are starters, made by the people who run this town to show how it goes. Yours would be the first from a visitor.',
  keptWaits: (name: string) => `${name} stands here now. Others can see it once it is checked.`, kept: (name: string) => `${name} stands here now, with your name on it. It stays when you leave.`,
  proud: (name: string) => `You made this: ${name}.`, proudSmall: 'You find it again under “What others made”. Anybody who comes down this road can see it.', proudWaits: 'You find it again under “What others made”. Others can see it once somebody has checked it.', toTown: 'Back to town', again: 'Make another one',
  nobody: 'Nothing from anybody else stands here yet.',
  line: (by: string, when: string, what: string) => `By ${by}${when ? `, ${when}` : ''}. ${what}`, by: (who: string) => `By ${who}`, byAnAi: (ai: string) => `By ${ai}, an AI.`,
  pieces: (n: number) => `${n} pieces.`, changed: (n: number) => `${n} people worked on it.`,
  islands: 'Whole islands', sail: 'Sail there',
  you2: 'Your turn', how: 'Say what you want in your own words, or let your own AI build it. It stays after you leave. No account needed.',
  madeBy: (name: string, by: string, when: string) => `${name}. Made by ${by}${when ? `, ${when}` : ''}.`,
  file: 'It is one small text file. Watch it get built.', fileHow: 'It is one small text file that anybody can write, or ask their AI to write.',
  fileAi: (ai: string, by: string) => ai === by ? `${ai} is an AI. It wrote this as one small text file. Yours can do that too.` : `${by} made it with an AI called ${ai}, as one small text file. Yours can do that too.`,
  freeName: 'A free place', freeRow: 'The next free stump on the Makers’ Road, for anything you like', theirs: 'What others made',
  freeStump: 'This stump is free. What should stand here?', freeSmall: 'Everything along this road was added by somebody. Say what you want, or let your own AI build it.',
  howMade: (n: number, kinds: number) => `${n} simple pieces: ${kinds} ${kinds === 1 ? 'shape' : 'different shapes'}, stuck together. That is all it takes.`,
  then: (n: number) => `Then ${n} more ${n === 1 ? 'person' : 'people'} changed it. You can too.`,
  byHands: 'They changed it by hand, piece by piece, until it was right.',
  byWords: 'They said in a few words what they wanted, and it was built from that.',
  byAi: (who: string, ai?: string) => ai ? `${who} made it together with an AI called ${ai}. The AI drew it, and ${who} said yes.` : `${who} made it with the help of an AI.`, aiShort: (ai?: string) => ai ? `With an AI called ${ai}.` : 'With an AI.',
  yourTurn: 'Now you. What should stand here?', yourTurnSmall: 'Describe it in a few words and it gets built. Or bring your own AI and let it build with you.',
  make: 'Make something', withAi: 'Bring my AI', another: 'Show me another one',
  landed: 'Everything with a name on it was made by somebody. You can make something too.',
  invite: 'Somebody made something over there. Come, I will show you how.',
};
/** Changing a thing by hand, one piece at a time. */
export const HAND = {
  start: 'Change it by hand', tap: 'Tap a piece of it.', tapMore: 'Then colour it, drag it, or change its size.',
  piece: 'This piece', pieceMore: 'Drag it to move it. Pick a colour.', big: 'Bigger', small: 'Smaller', copy: 'Copy it', off: 'Take it away', undo: 'Undo', done: 'Done',
  no: 'That does not work with this piece.',
};
export const BUILD = {
  leave: 'Make something here. It stays after you leave.', what: 'What I made', empty: 'Empty spots', go: 'Take me there',
  none: 'Nothing kept yet. What you build in town shows up here.',
  signs: { thing: 'Make a thing', isle: 'Start an island', log: 'Put a log in the pond', agent: 'Bring my AI', wish: 'Make a wish', home: 'Build a home' }, myHome: 'Find my home',
  github: 'Change code on GitHub',
  state: { standing: 'Standing in town', waiting: 'Waiting for a look', building: 'Being built', built: 'Built', 'not-this-time': 'Not this time', replaced: 'A newer version stands there', removed: 'Taken down', rim: 'In the pond', raised: 'Raised into the tree', island: 'Kept on the lake' },
  undo: 'Take it back', undone: 'Taken back.',
  landing: 'Back to the landing', log: 'A log for the pond', logFull: 'The pond has no gap for you right now.', openSpot: 'Choose an empty spot.',
};
/** The one thing everybody is making. `name` fits after "making": places to sit. */
export const TOGETHER = {
  title: 'An idea for right now', make: 'Make one', now: (name: string) => `The town could use some ${name}.`,
  count: (have: number, need: number, makers: number) => have ? `${have} of ${need} so far, by ${makers} ${makers === 1 ? 'beaver' : 'beavers'}.` : `None of ${need} yet. Yours could be the first.`,
  lone: 'It takes at least two beavers. Invite somebody, or wait for one.',
  next: 'Up to two each. Shared wishes help pick what comes next.',
  lanterns: (n: number) => n === 1 ? 'One lantern on the pond, for one thing finished together.' : `${n} things finished together. The pond keeps a lantern for each, as far as they fit.`,
  sign: (name: string, have: number, need: number) => `Together: ${name}, ${have} of ${need}`,
  done: (name: string, makers: number) => `${name[0]!.toUpperCase()}${name.slice(1)}: finished, by ${makers} beavers.`, lantern: 'A new lantern is on the pond.',
  landed: (name: string) => `The town is making ${name}. Add one from Pockets.`,
  counted: (name: string, have: number, need: number) => `That one counts. ${have} of ${need} ${name}.`,
  full: 'No room for a new sketch. Stand by a thing and choose “Change it”. Changes can count too.',
};
export const PEOPLE = {
  invite: 'Invite a friend', watch: 'Watch for a visitor', watching: 'Watching for a visitor',
  arrived: 'Somebody came to Nearly', count: (n: number | null) => n === null ? 'People \u00b7 \u2026' : `People \u00b7 ${n}`,
  bell: 'Dusk Bell', bellActive: 'The Dusk Bell is ringing.', bellNext: (time: string) => `Next bell ${time}.`, calendar: 'Add to my calendar',
  quiet: 'It\u2019s quiet. Only you.', left: (h: number) => h < 2 ? 'Somebody left within the last hour.' : `Somebody left about ${h} hours ago.`,
  paw: 'Hold out a paw', release: 'Let go', hide: 'Hide this beaver', report: 'Report', reported: 'Sent to whoever looks after the town.',
  privateLine: 'A line only for them', send: 'Send',
  share: 'Share link', copy: 'Copy link', shareLink: 'Invite link', linkCopied: 'Link copied.', qr: 'Scan to join Nearly',
  inviteLead: 'Send this link, or let a friend scan it here. You land in the same pond. Only people with the link are in this room, though logs and things you build still stand in town.', offlineInvite: 'You can invite a friend once the town is online.',
  card: 'Hold up a card', waved: (name: string) => `${name} waved to you.`, nobodyToWave: 'Nobody close enough to wave to.',
  highPaw: 'High paw!', twoWaves: 'Two waves make a hello.',
  met: (name: string) => `You found ${name}.`,
  waiting: (name: string) => `${name} is waiting in Nearly.`, coming: (name: string) => `${name} is coming down.`,
  closeBy: (name: string, n: number) => `${name} \u00b7 ${n} m`, across: (name: string) => `${name} \u00b7 across the lake`,
  looking: 'Looking for the town\u2026', goShort: 'Go', more: 'More', peg: (n: number | null) => n === null ? '…' : String(n), wave: 'Wave', waveKey: 'Wave (V)',
  pond: 'at the pond', workshop: 'by the workshop', fire: 'by the fire', high: 'up the mushrooms',
  dam: 'on the dam', flume: 'in the flume', town: 'in town', island: 'on an island', on: (name: string) => `on ${name}`,
};
export const COMMON = { close: 'Close', back: 'Back to Pockets', copied: 'Copied', copyByHand: 'Your browser blocked copying. Copy this by hand:', soon: 'The valley is still growing. One moment.' };

/* ---------- The menu ---------- */
export const MENU = {
  agentNone: 'Claude, ChatGPT and others. Or none at all',
  isleNone: 'None yet. Describe one in a sentence',
  lake: (n: number) => (n === 0 ? 'No islands to visit yet' : n === 1 ? 'One island to visit' : `${n} islands to visit`),
  news: (n: number) => (n === 1 ? 'One new thing' : `${n} new things`),
};

export const time = {
  hours: (h: number, m: number) => (m ? `${h} h ${m} min` : `${h} h`),
  minutes: (m: number) => `${m} min`,
  soon: 'Under a minute',
};

/* ---------- My island ---------- */
export const ISLE = {
  /* Your islands. Some people look for "my worlds", so the first line says both. */
  worlds: 'Your own small worlds, out on the lake.',
  new: 'Start a new island',
  newMore: 'Your other islands stay as they are.',
  all: 'All my islands',
  waiting: 'Not saved in town yet. Download a copy before you leave.',
  here: 'You are here',
  tools: 'Change or share it',
  name: 'Its name',
  rename: 'Rename it',
  change: 'Change it with words',
  changeHere: 'Sail there first. Then say what should change.',
  copy: 'Make a copy',
  remove: 'Delete this island',
  /* Deleting. No jokes here. */
  confirm: (name: string) => `Delete “${name}”?`,
  confirmMore: 'It leaves the lake for everyone, and anyone on it sails home. You can bring it back for 30 days, or until you delete another one.',
  confirmGo: 'Delete it',
  cancel: 'Keep it',
  report: 'Report this island', reported: 'Thank you. Somebody will look at it.',
  gitUntouched: 'Only the link goes. The file in your GitHub repository is not touched.',
  removed: (name: string) => `“${name}” is deleted.`,
  restore: 'Bring it back',
  limit: 'The town can keep up to eight islands for you. Download one or delete one to make room.',

  none: 'Keep a small world of your own out on the lake. Describe it in a sentence, and change it whenever you like.',
  field: 'What is your island like?',
  /** Grey words that rotate while the line is empty. */
  ghosts: ['a ring of black sand where rain falls upwards', 'a tall spire with pines and slow snow', 'a crescent of willows, always evening', 'mostly mushrooms, and very light gravity', 'three small islands and a lot of stars'],
  start: 'Build it',
  honest: 'Matches your words to land, sky and trees. No AI is used. Your own AI can suggest more.',
  or: 'Or start from one of these',
  seeds: [
    { name: 'Upside-down rain', words: 'a ring island where rain falls upwards', shape: 'ring' },
    { name: 'One tall hill', words: 'a tall spire with pines and slow snow', shape: 'spire' },
    { name: 'Willow bay', words: 'a crescent of willows with lanterns drifting sideways', shape: 'crescent' },
  ],
  go: 'Sail there',
  leave: 'Back to town',
  door: 'Who can visit?',
  doors: { me: 'Only me', link: 'Friends I invite', open: 'Anyone on the lake' },
  file: 'Save or load a file',
  fileMore: 'Your island is one plain text file. Save a copy, edit it, or load one back.',
  save: 'Download file',
  open: 'Load a file',
  git: 'Keep it on GitHub',
  gitMore: 'Save it as beaververse.json in a public GitHub repository, then link it below.',
  gitField: 'Repository',
  gitGhost: 'your-name/your-island',
  gitGo: 'Link it',
  gitBad: 'It should look like your-name/your-island.',
  gitLinked: (repo: string) => `Linked to ${repo}. Change the file there and the island changes here.`,
  agent: 'Change it with your AI',
  agentMore: 'Bring your AI, sail here together and ask it for something. It suggests, you decide, and what stands here stays.',
};

/* ---------- The lake ---------- */
export const LAKE = {
  intro: 'Every light is an island somebody made. Pick one to sail there.',
  empty: 'No islands out there yet. Somebody has to be first, and it may as well be you.',
  start: 'Start an island',
  go: 'Sail there',
  by: (maker: string) => `by ${maker}`,
  from: (repo: string) => `kept at github.com/${repo}`,
};

/* ---------- What my light thinks I like ---------- */
export const BEADS = {
  intro: GIFT.guesses,
  empty: 'No guesses yet. You two barely know each other.',
  stopped: GIFT.stopped,
  notMe: 'Not me',
  forget: 'Clear all guesses',
  stop: 'Stop guessing',
  start: 'Start guessing again',
};

/* ---------- Me ---------- */
export const ME = {
  name: 'Name',
  another: 'Random name',
  fur: 'Fur',
  /* The names of the furs are in src/play/beaver.ts, beside their colours. */
  scarf: 'Scarf',
  scarves: ['Indigo', 'Red', 'Amber', 'Green', 'Plum', 'Teal', 'Pink', 'Cream', 'Black'],
  hat: 'Hat', noHat: 'No hat',
  friend: 'Invite a friend',
  friendMore: 'Send this link and they land in the same pond with you. Only people with the link are in this room, though logs and things you build still stand in town.',
  friendGo: 'Copy invite link',
  key: 'Your private beaver link',
  keyMore: 'Open this link on another device to bring your beaver along. Anyone with it becomes you, so keep it to yourself.',
  keyGo: 'Copy private link',
  others: 'Other beavers in this browser', othersMore: 'Nobody is lost when you switch. Each keeps their own islands and notebook.',
  be: (name: string) => (name ? `Be ${name}` : 'Be the other one'),
  /** When a link brings a whole beaver along. It may be your own from another device, or somebody's trick. */
  linked: 'This link brings a beaver with it.', linkedMore: 'Only say yes if it is your own, from your other device. Whoever made the link can be that beaver too, and read its notebook.',
  linkedMine: (name: string) => (name ? `${name} stays in this browser either way.` : 'Your beaver stays in this browser either way.'),
  linkedYes: 'It is mine', linkedNo: 'Leave it',
  /** The town said no at the door. These stay on screen until somebody presses the button. */
  roomNo: (why: string) => `${why} You are in the open town instead.`, roomOk: 'All right', reload: 'Reload', again: 'Try again', here: 'Be here instead',
  noMemory: 'This browser couldn’t save everything. Download any waiting islands and copy your private beaver link in Pockets.',
};

/* ---------- Say something ---------- */
export const SAY = {
  strangers: 'Pick a line to say out loud. To type freely, invite a friend or hold a paw.',
  friends: 'Everyone here came by a friend’s link, so you can type or pick a line.',
  field: 'What do you want to say?',
  go: 'Say it',
};

/* ---------- Wishes ---------- */
export const WISHES = {
  intro: 'Write down something you would like to see in this world. Every wish gets read, and some may be in the next update.',
  empty: 'You have not wished for anything yet.',
  field: 'What would you like to see here?',
  ghosts: ['a bench that tips when you both sit down', 'a door in a rock that goes nowhere useful', 'something that whistles when the wind is right', 'a very small post office', 'steps down to the water, for frogs'],
  go: 'Put it on the wish tree',
  share: 'Other visitors may read it too',
  backing: (n: number) => n === 1 ? 'One beaver wants this too' : `${n} beavers want this too`,
  back: 'I want this too',
  backed: 'You want this too',
  /** Other people's wishes hang there too, but only their makers may read them. */
  others: (n: number) => (n === 1 ? 'There is one more wish here. Only the beaver who made it can read it.' : `There are ${n} more wishes here. Only the beavers who made them can read them.`),
  states: { waiting: 'Waiting. Nobody has built it yet.', building: 'Being built now.', built: 'Built.', 'not-this-time': 'Not built this round.' },
};

/* ---------- News ---------- */
export const NEWS = { empty: 'Nothing new since you were last here.' };

/* ---------- Settings ---------- */
export const SETTINGS = {
  on: 'on',
  off: 'off',
  sound: ['Sound', ''],
  quietPond: ['Quieter pond', 'Turns the pond music down and leaves the rest of town on.'],
  steady: ['Steady camera', 'Stops the camera swaying and jolting.'],
  tapToHold: ['Tap instead of hold', 'Tap once to wind up a slap, tap again to let go.'],
  bigText: ['Bigger text', ''],
  pulse: ['Help the town learn', 'Send anonymous play steps and busy or rough spots in town.'],
  quality: 'Graphics',
  qualities: { low: 'Low', mid: 'Medium', high: 'High' },
  qualityMore: 'The page reloads to change this.',
} as const;

/* ---------- About ---------- */
export const SOURCE = 'https://github.com/FelixKruger/beaververse';
export const ABOUT = {
  story: 'Beavers chewed the biggest tree in the world almost all the way through. They stopped a few bites short and have propped it up ever since. The town underneath is called Nearly.',
  open: 'Open source',
  openMore: 'It is all open source, under the AGPL. Read it, run your own, change it. If you put your version online, share its source too.',
  source: 'Read the source',
  own: 'Friends of the town',
  ownMore: 'The AI Beavers are a community in Hamburg who meet to build things together. If you like it here, you would like them. Nearly is an independent project, not an official product of theirs.',
  ownGo: 'Visit the AI Beavers', ownUrl: 'https://ai-beavers.com/',
  kept: 'What is stored',
  keptMore: [
    'In this browser: your key, your name and looks, your settings, your islands, your notebook, hidden beavers, and what your light has guessed.',
    'On the town’s server: your name and looks, what you made, wished for or reported, your islands, your notebook, AIs you let in and what they still have waiting for you, and when you were last here.',
    'Tansy may use a small AI model. Her tag says AI then; her written answers work without one. Only you see your answers. Talk preferences last for this visit.',
    'Each room keeps up to 30 chat lines in memory for 20 minutes. New arrivals can read up to 10 from the last 10 minutes. Private paw messages go only to the pair.',
    'The owner can review reported lines and up to four earlier lines for 14 days. The town keeps up to 100 reports, counts written and refused lines, and uses coded network addresses for reports and typing pauses.',
    'If you help the town learn, it counts public play steps, phone or computer, new or returning visits, company, rough time bands, and eight-metre squares where people spend time and leave. The last 200 anonymous step lists last up to 14 days.',
    'The sketch can send a few words from a fixed building vocabulary. A word only stays after three visits use it. Play counts carry no name, key, chat, wish, or address. Do Not Track and Global Privacy Control turn them off.',
  ],
};

/* ---------- Money ----------
   Playing is free and stays that way. Giving buys nothing, and the words say so. Running your own town? Put your own
   address here, or leave it empty and every trace of this disappears. */
export const SUPPORT = {
  url: 'https://ko-fi.com/felixthebuilder',
  title: 'Keep the lamps lit',
  more: 'Playing is free, and a tip buys no advantage. It pays for keeping the town open first, then thanks the beaver who builds it.',
  go: 'Leave a tip on Ko-fi',
};

/* ---------- Which key does what ---------- */
export const CONTROLS = {
  jump: 'Jump', light: 'Your light',
  /** Said once, the first time you stand in town. */
  teachKeys: 'Walk with W A S D or the arrow keys. Space jumps. F slaps your tail.',
  teachTouch: 'Put your left thumb down and push to walk. The arrow jumps, the tail slaps.',
  walkKeys: 'Walk with W A S D or the arrow keys. Drag with the mouse to look around.', walkTouch: 'Put your left thumb down anywhere on this side and push. That is how you walk.',
  keys: 'Keys',
  list: [
    ['W A S D', 'walk'], ['Space', 'jump; hold to go higher'], ['F', 'slap your tail; hold for a bigger wave. If you carry a log, put it down'], ['E', 'use what is in front of you'],
    ['Q', 'talk to your light'], ['Enter', 'open the chat'], ['Tab', 'use the grey text'], ['Esc', 'close'],
  ] as const,
};

export const CHAT = {
  title: 'Town chat', friends: 'Friends in this room can read these lines.', public: 'Everyone in this town can read these lines.',
  first: 'Everyone in town can read town chat. Be kind. No links or contact details. Only say what you would say in front of a child.',
  agree: 'I understand', field: 'Write a line', send: 'Send', you: '(you)', more: 'More options for', hide: 'Hide this beaver', report: 'Report this line',
  setting: 'Show town chat', hint: 'Turn off typed lines and speech bubbles from other beavers in the open town. Quick phrases still show.',
  rest: 'Chat is resting. You can still use the phrases.', off: 'Town chat is off in Settings. You can still use the phrases.',
  length: 'Write one line of up to 140 letters.', words: 'Please use kind words that are safe for children.',
  link: 'Leave out links.', contact: 'Leave out contact details and invitations to other apps.',
  personal: 'Please do not ask for ages, schools, addresses or pictures.', meeting: 'Please do not ask to meet in private or outside the game.',
  duplicate: 'You sent that line in the last minute. Please wait or write something new.',
  wait: 'Spend 15 seconds here and take a step before typing.', pace: 'Please wait a few seconds before sending another line.',
  pause: (n: number) => 'Typing is paused for ' + n + (n === 1 ? ' more minute.' : ' more minutes.') + ' You can still use the phrases.',
  reportWait: 'Hidden. Too many reports came from this network. The report was not sent.',
  missing: 'That line is no longer available to report.', reported: 'Reported. You will no longer see this beaver.',
  pair: 'This beaver is not receiving typed lines.',
  reason: 'Two people in different places reported this beaver. It cannot type for a day.',
  flagged: 'Reported line', allow: 'Allow again', week: 'Pause typing for a week',
  today: (written: number, refused: number) => 'Today, ' + written + ' lines written and ' + refused + ' lines refused.',
};
