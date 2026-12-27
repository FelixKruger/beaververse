// Every word about bringing an AI, in one place: the screen in the game, the sign-in page, and what the town says when a light arrives.
// What each AI's own buttons are called is not here but in shared/ais.ts, with the date somebody last checked it.
//
// The voice: plain, short, warm, true. Somebody's mother reads this. No "agent", "connector", "MCP" or "OAuth" where she can see it.
import type { Fix } from '../../shared/mend.ts';

/** The words on the buttons are the words an AI is told to say, so both come from here. */
export const DOOR = { yes: 'Let it in', no: 'Not mine' };

export const BRING = {
  title: 'Bring your AI',
  /** On the peg in the corner, always in sight. */
  peg: { none: 'Bring your AI', waiting: (name: string) => `Waiting for ${name}`, door: (name: string) => `${name} is at the door`, coming: (name: string) => `${name} is coming`, here: (name: string) => `${name} is here`, ideas: (n: number) => (n === 1 ? 'One idea for you' : `${n} ideas for you`) },
  lead: 'Your AI can come along. It flies beside you as a small light.',
  promise: 'It looks, talks and suggests. Only you decide what stays.',
  which: 'Which one do you talk to?',
  code: 'One that codes', codeMore: 'Claude Code, Codex, Cursor and others',
  none: 'I don’t have one', noneMore: 'You don’t need one',
  far: 'This town runs on your own computer, so only programs on it can come in.',
  farShort: 'can’t reach this town',
  more: 'How this works', moreUrl: './bring',
  /* One AI, step by step */
  letters: 'If a page asks for six letters, type these:', lettersLabel: 'Your six letters', lettersFar: 'Do this on your computer. When a page asks for six letters, type these:',
  copied: 'Copied', open: (name: string) => `Open ${name}`,
  send: 'Send this to my computer', sent: 'Link copied. Open it on your computer.', sendText: (name: string) => `Bring ${name} to Nearly:`,
  needsComputer: (name: string) => `${name} has to be connected on a computer, once. After that you can use it from your phone.`,
  codesOnComputer: (name: string) => `${name} lives on a computer. Connect it there, and play here.`,
  instead: 'Or use it right now by copy and paste', nap: 'Go ahead. Your beaver naps here until you are back.',
  /* The live line at the bottom */
  waiting: (name: string | null) => (name ? `Waiting for ${name}…` : 'Waiting…'), waitingMore: 'This changes by itself.',
  slow: 'Nothing yet?', again: 'Start again',
  coming: (name: string) => `You let ${name} in. It is on its way…`,
  /* At the door */
  knock: (name: string) => `${name} is at the door`,
  match: 'It should be showing you these two words:',
  careful: 'Other words, or you did not ask for this? Then it is not yours.',
  /* Here */
  now: 'Now say this to it',
  tapCopy: 'Tap one to copy it.', tapSay: 'Tap one. It is listening right now.',
  pasteIn: (name: string) => `Copied. Paste it in ${name}.`, saidIt: 'Said. It is thinking.',
  own: 'Or say anything you like.',
  resting: (name: string) => `${name} is resting. It wakes when you write to it.`,
  ideas: (n: number) => (n === 1 ? 'One idea is waiting for you' : `${n} ideas are waiting for you`), see: 'Look at it', seeFar: 'Sail there and look',
  can: 'It sees what is near you in town, never your screen or your files.',
  talk: 'Talk to it here', remember: 'Let it come back by itself', remembered: 'It comes back by itself until you send it home.', left: (time: string) => `It stays for ${time}.`,
  home: 'Send it home', another: 'Bring a different one', manage: 'AIs you have let in', remove: 'Remove', last: (when: string) => `last here ${when}`,
  meet: 'Let it talk to friends’ AIs', meetMore: 'Only in this room, out loud, where you can both read it. It uses your AI plan and theirs.',
  /* Codes */
  codes: 'Which one?', other: 'Something else', otherMore: 'Any AI that can use the web',
  otherAddress: 'If it has a place to add a server, give it this address:', copyAddress: 'Copy the address',
  otherInvite: 'If it does not, but it can open web pages by itself, paste it this invitation. It works once, for ten minutes.', copyInvite: 'Copy the invitation',
  /* No AI */
  noneLead: 'Everything here works without one.',
  sketch: 'Say it in words', sketchMore: 'The town matches your words to shapes. No AI, no account.',
  borrow: 'Borrow any chat AI', borrowMore: 'Copy a request, paste the answer. Nothing to connect.',
  wish: 'Hang a wish', wishMore: 'Somebody may build it for you.',
};

/** Ready first requests. `n` is Nearly, so a chat AI knows which of its connections is meant. */
export const FIRST = {
  build: (where: string) => `Come to Nearly and build something with me ${where}.`,
  look: 'Look around in Nearly and tell me what you see.',
  hat: 'Make a hat for Old Plonk in Nearly.',
  isle: 'Look at my island in Nearly and suggest one thing for it.',
  spots: { 'fire-side': 'by the fire', signpost: 'by the signpost', 'creek-stone': 'by the creek', 'footbridge-end': 'by the footbridge', 'root-hollow': 'in the root hollow', 'big-root': 'on the big root', 'workshop-yard': 'in the workshop yard', 'wish-branch': 'for the wish tree', 'west-lawn': 'on the west lawn', 'east-lawn': 'on the east lawn', meadow: 'in the meadow', 'willow-bank': 'by the willow', 'crest-rail': 'up on the dam', 'bite-shelf': 'up in the tree' } as Record<string, string>,
};

export const RECIPE = {
  title: 'Borrow a chat AI', what: 'What should it make?', ghosts: ['a stool that looks a bit worried', 'a lantern with one moth', 'a snail with a teapot for a house', 'a horn that toots when I slap the pond'],
  forSpot: (where: string, size: number) => `It goes ${where}. There is room for ${size} m.`, forHat: 'It goes on Old Plonk’s head.', forIsle: 'It goes in front of you, on your island.', full: 'Every spot in town is taken, so this will be a hat for Old Plonk.',
  hat: 'Make it a hat instead', spot: 'Make it for the empty spot instead',
  copy: 'Copy the request', copied: 'Copied. Paste it into any chat AI.',
  give: 'Paste it into any chat AI. Then copy its whole answer.',
  paste: 'Paste the answer here', show: 'Show it in town', pasteShow: 'Paste and show it',
  empty: 'There is nothing pasted yet.', nothing: 'I can’t find a thing in that. Copy the whole answer, with all the brackets.', broken: (why: string) => `Almost. ${why}`,
  fix: 'Copy this for your AI', fixed: 'Copied. Paste it into the same chat.',
  change: 'What should be different?', changeGo: 'Copy the change', changed: 'Copied. Paste it into the same chat, then bring the new answer back here.', changeGhosts: ['make it taller', 'give it one warm light', 'more crooked', 'fewer pieces, bigger ones'],
};
/** What was put right in something an AI wrote, so nobody wonders. Fits after "I". */
export const MENDED: Record<Fix, string> = {
  ground: 'put it down on the ground', hook: 'hung it from the top', smaller: 'made it smaller so it fits', bigger: 'made it bigger so you can see it', middle: 'moved it to the middle', fewer: 'left out the smallest pieces',
  dimmer: 'turned some of its light down', joined: 'pushed loose pieces together', shapes: 'guessed a few shapes and colours', notes: 'tuned its notes to the pond', 'cut-off': 'used what was there, because the answer was cut off', name: 'gave it a name',
};
export const mended = (did: readonly Fix[]): string => { const all = did.map((d) => MENDED[d]); return all.length ? `I ${all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]}.` : ''; };

/** An outline standing in town, waiting for a word. */
export const OFFER = {
  by: (name: string, what: string) => `${name} suggests: ${what}`, pasted: (what: string) => `From your chat AI: ${what}`, log: (name: string, slot: number) => `${name} made a log for gap ${slot}.`,
  keep: 'Keep it', change: 'Change it', no: 'No', bigger: 'Bigger', wonkier: 'More crooked', glow: 'Make it glow',
  ask: 'What should be different?', askGo: 'Ask for it', asked: (name: string) => `${name} knows. The new one shows up here.`, askedChat: (name: string) => `${name} reads this when you write to it. Say: look at Nearly.`, back: 'Go back', self: 'Or change it yourself',
  changeWords: (what: string, words: string, id: string) => `About your suggestion “${what}” (${id}): ${words}`,
  /** Something came while they were busy with something else. */
  waits: (name: string, n: number) => (n > 1 ? `${name} has ${n} ideas for you. They wait until you are done here.` : `${name} has an idea for you. It waits until you are done here.`),
  isleWaits: (name: string, isle: string) => `${name} has an idea for ${isle}. Sail there to see it.`,
  back2: (name: string, n: number) => (n === 1 ? `While you were gone, ${name} left an idea.` : `While you were gone, ${name} left ${n} ideas.`),
  held: 'Only you see it until somebody has had a look.',
  changesIsle: (parts: string[]) => `It changes ${parts.join(', ')}. Everything you have stays.`, addsIsle: (n: number) => (n === 1 ? 'It adds one thing. Everything you have stays.' : `It adds ${n} things. Everything you have stays.`),
  isleParts: { name: 'the name', land: 'the land', sky: 'the sky', air: 'the air', falls: 'what falls', water: 'the water', trees: 'the trees', keep: 'which trees stay', things: 'things' } as Record<string, string>,
};

/** What the town says when a light comes, goes or cannot be reached. */
export const LIGHT = {
  /** Said by the town, not by the AI. Nothing is ever put into its mouth. */
  here: (name: string, sees: string | null) => (sees ? `${name} is here. It can see ${sees}.` : `${name} is here.`),
  back: (name: string) => `${name} is here again.`,
  home: 'Sent home. It can’t see or do anything here any more.',
  napping: 'napping',
  reads: (name: string) => `${name} reads this the next time you write to it.`,
  sees: { spot: (asks: string) => `an empty spot that asks for ${asks}`, pond: 'the pond', fire: 'the fire', isle: 'your whole island', and: (a: string, b: string) => `${a}, and ${b}` },
};

/** The page an AI opens so that its person can say yes. It stands on its own, outside the game. */
export const PAGE = {
  title: 'A light for your beaver', asks: (name: string) => `${name} wants to come in`,
  rights: 'It can look around, talk to you and show ideas. On your own plot, one yes lets it build one job while you watch. You can stop it or take it back.',
  for: 'For', allow: DOOR.yes, deny: 'No, thank you',
  here: 'It says it is a program on this computer.', there: (host: string) => `It says it is ${host}.`, careful: 'Only say yes if you just asked for this.',
  after: 'Then go back to the town. It meets you there.',
  letters: 'Type your six letters', lettersMore: 'You see them in the town, on the page “Bring your AI”.', lettersGo: 'Knock',
  wrong: 'These letters don’t open anything. Look at the town again: they change every few minutes.', pace: 'Too many tries. Wait half a minute.', done: 'That was one try too many. Start again in your AI.',
  look: 'Now look at the town', lookMore: 'It asks you there, and shows these two words:', waiting: 'Waiting for your answer there…', no: 'You said no, so nothing happened.', late: 'Nobody answered. Start again in your AI.', full: 'You have let in eight AIs already. Remove one in the town first, under “Bring your AI”.',
  other: 'Not your beaver? Type six letters instead', newcomer: 'I have never been to Nearly', make: 'Make my beaver', open: 'Open the town', going: 'All right. Going back…',
  details: 'Who is asking, exactly', program: 'Program:', returns: 'Your answer goes to:', failed: 'That did not work. Open the town and try again.',
  notebook: 'Your notebook stays closed to it unless you open it there. You can send it home at any time.',
};

/** The page at /bring, for somebody who is not in the game yet. */
export const SITE = {
  title: 'Bring your AI to Nearly', head: 'Bring your AI', picture: 'A wooden beaver town at dusk, under a giant tree',
  lead: 'Nearly is a small 3D town in your browser. You are a beaver. Your AI can come along as a small light at your shoulder, and the two of you build things together.',
  walkIn: 'Walk in', free: 'Free. No account, no download.',
  how: 'How it goes', how1: 'Walk into the town and tap “Bring your AI” in the corner.', how2: 'Say which one you talk to. It shows you two or three steps, and you press “Let it in”.', how3: 'A spark comes down from the tree. Now ask it for something: “Build something with me by the fire.”',
  start: 'It is easiest from inside the town. Here are the same steps, for when you do them on another computer.', coders: 'For people who code', then: 'And then:', stuck: 'Stuck?', source: 'Their own page about it',
  otherMore: 'Any AI that can use a remote MCP server, or web requests', otherSix: 'It signs in by itself. If it can’t, use the address with /invite at the end, and give it the six letters from the town.',
  checked: (day: string) => `These steps come from each maker’s own pages, read on ${day}. We have not tried them with real accounts, so tell us when something is different.`, correct: 'Is a line out of date? Correct it here.',
  letters: 'What the six letters are for', lettersMore: 'You play on your phone and connect your AI on a computer? Then the computer does not know which beaver is yours. The town shows you six letters. Type them on the page, and the town asks you if it may come in. They work once, for ten minutes, and all they do is knock.',
  may: 'What it may do', yes: 'It may', no: 'It may not', can: ['see where you are and what stands near you', 'say a line that only you can read', 'show you an idea as a pale outline', 'build one job on your own plot after you say yes', 'read your notebook, only if you switch that on'], cannot: ['build, change or remove anything without your yes', 'see your screen, your files or your passwords', 'talk to anybody else, except a friend’s AI when you both allow it', 'stay when you send it home. That works at once'],
  none: 'No AI? No problem', noneMore: 'You can play everything without one. You can also say what you want in plain words, and the town makes it from simple shapes. Or tap “I don’t have one”, copy a request into any chat AI, and paste the answer back. Nothing has to be connected for that.',
  add: 'Put something of your own in the town', addGame: 'From inside the game', addGameMore: 'Go to an empty spot, say what should stand there, and keep it. If it passes a few plain checks, everybody sees it right away.', addAi: 'With your AI', addAiMore: 'Ask it to make something for an empty spot, a hat for Old Plonk, or something for your own island. You see an outline first. Keep it, change it, or say no.', addFile: 'With one file on GitHub', addFileMore: 'A thing is one small text file: shapes, colours and habits. Send it in, and a person looks at it.', addFileHow: 'How that works',
  forAis: 'Are you an AI? Read', source2: 'All of it is open source, on',
};
