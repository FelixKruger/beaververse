// Lines the game itself says. The rest of the words on screen live in src/ui/words.ts. Both are meant to be rewritten.
// Rules: short, warm, dry. True, always. No exclamation marks unless a beaver would shout.
export const lines = {
  /** The gate: while the town loads, once it is ready, and if they pressed too early. */
  hold: 'Loading',
  letGo: 'Let go',
  nearly: 'Almost ready',
  slipIn: 'Skip the ride',
  slap: 'Slap',
  slapDry: 'Slap',
  flop: {
    dusk: 'Dusk Bell flops',
    action: 'Land flat',
    start: 'Bounce up.\nMind your hat.',
    jump: 'Jump. Spin.\nLand flat.',
    tonight: 'Flops tonight',
    empty: 'Still dry.\nEven the frog.',
    judges: ['Bramble', 'Old Plonk', 'Frog'],
  },
  notNow: 'Not now',
  madeIt: 'That stays here now. Pockets, then Build something, shows all you made.',
  sit: 'Sit down',
  pick: 'Pick it up',
  how: 'How does this work?',

  log: { bump: 'A log bumps your foot. It would like to be bitten.', text: 'Spare logs. They would like to be bitten.', small: 'Chew one into a note to plug a leak in the pond.', chew: 'Chew it' },
  rub: 'Drag the log to chew. Thin the middle for a low note, the ends for a high one.',
  thatsIt: 'Done chewing',
  usePlain: 'or leave it plain',
  carry: 'Carry it to a leak at the pond’s edge.',
  logKept: (n: number) => `Log ${n}. Yours. Every wave across the pond will play it.`,
  raised: 'Fourteen logs, a full ring. Up they go to hold the tree.',

  gap: {
    offer: (n: string, slot: number) => `${n} made a log for gap ${slot}. Set it in the song?`, offerKeep: 'Set it',
    open: 'Water is getting out.',
    shove: 'Shove it in',
    yours: 'This gap plays with your log across the pond. Someone else must plug it.',
    send: 'Invite a friend',
    leave: 'Leave it for someone',
    message: "I plugged a log in Nearly, and only someone else can fill the gap across from it. Come help?",
  },
  rim: { river: 'A pond log placed by the river. Every wave plays it.', mine: 'Your log. Those are your tooth marks.', theirs: (who?: string) => (who ? `${who} chewed this log.` : 'Somebody chewed this log.'), ring: 'Hear its note' },

  perch: { text: 'Your own AI agent can fly here as this light.', small: 'Works with Claude Code, Codex, or other AI tools. Runs on your account, not ours.', connect: 'Invite my agent', fine: 'Keep the town light' },
  /** Your own small light. Without an agent it is a guide with a list, and never pretends to be more. */
  light: {
    hello: 'I am the town light. I can show you round, or keep quiet.',
    text: 'I know my way round here. What would you like?', small: 'I am a small script with a good memory for places. Your own AI agent could fly here instead.',
    show: 'Show me somewhere', invite: 'Invite my AI agent', guesses: 'What have you noticed?', hush: 'Never mind',
    again: 'You have seen all I know. Pick any light and walk towards it.',
  },
  /** Where it leads, nearest things first. The names are places in src/play/nudges.ts. */
  sights: [
    ['far stump', 'This way. Slap from the far stump and the wave runs backwards.'], ['wish-tree', 'This way. People hang wishes on this tree.'], ['nook', 'This way. One of the waterfalls is hiding a bench.'],
    ['workshop', 'This way. Old Plonk has some unfinished cousins in here.'], ['bite', 'Up we go. This is where they stopped chewing.'], ['dock', 'Up we go. The boats for the islands tie up here.'],
    ['high board', 'Up we go. Walk to the end of the plank. Belly first is traditional.'], ['willow', 'This way. A quiet place to look at the water.'], ['steward', 'This way. Bramble will measure you. It does not hurt.'],
  ] as const,
  agent: { talk: (n: string) => `Talk to ${n}`, only: (n: string) => `Only ${n} sees what you write here.`, here: (n: string) => `${n} is now the light at your shoulder.`, home: 'Sent home. It can no longer see or do anything here.', of: (n: string, who: string) => `${n}, ${who}'s agent` },

  wish: { text: 'Hang a wish here. The night shift reads them, and some get built.', make: 'Hang a wish', read: 'See my wishes', hung: 'Wish hung. Only you, whoever looks after the town and the night shift can read it.', shared: 'Wish hung. Once it has been looked at, others can read it and put a paw behind it.', title: 'What do you wish were in town?' },
  fire: { text: 'Room by the fire.' },
  nook: { text: 'A dry seat behind the waterfall. Nothing to do here.' },
  dock: { text: 'Boats leave here for your island and other people’s.', start: 'Start my own island', mine: 'Sail to my island', look: 'Visit other islands' },
  /** Real people, so real words: who they are, that they are friends, and that this is not theirs. */
  friends: {
    arms: [['Hamburg', 'AI Beavers, friends'], ['The islands', 'yours included'], ['The sea', 'eventually']] as const,
    text: 'Hamburg. The AI Beavers meet there and build things together.', small: 'Real people, and friends of this town. Nearly is not their official project.',
    go: 'Visit their page', url: 'https://ai-beavers.com/',
  },
  gate: { text: 'Top of the flume. The lake pushes behind this log.', ride: 'Ride the flume again' },
  plonk: { text: (hat: string | null) => (hat ? `Old Plonk is wearing: ${hat.toLowerCase()}.` : 'Old Plonk would like a hat.'), make: 'Make him a hat', leave: 'Leave him be' },

  person: { near: (n: string) => n, paw: 'Bring them along', say: 'Say something', offered: 'You held out a paw, inviting them to follow you.', paws: (n: string) => `${n} holds out a paw. Follow them?`, go: 'Follow them', after: 'Sail after them', sailed: (n: string, isle?: string) => `${n} has sailed to ${isle ? isle : 'an island'}.`, together: (n: string) => `${n} is following you. Lead the way.` },
  invite: 'Come visit Nearly and slap the pond with me.',
  copied: { friend: 'Link copied. Send it so they land in your pond.', key: 'Private link copied. Keep it to yourself; it opens your beaver anywhere.', invitation: 'Invite copied. Paste it into your AI agent.', gap: 'Link copied. Only someone else can plug that gap.' } as Record<'friend' | 'key' | 'invitation' | 'gap', string>,
  company: { alone: 'Playing alone. What you make is kept in this browser.', lost: 'Lost connection to the town. Trying again.', justYou: 'Just you right now.', others: (n: number) => (n === 1 ? 'One other beaver is here.' : `${n} other beavers are here.`) },

  bramble: {
    hello: 'Bramble measures things. She has already measured you.',
    asks: [
      { ask: 'What is this place?', answer: 'Beavers chewed that tree nearly through, then stopped. We have been holding it up since. Nobody will say whose idea it was.' },
      { ask: 'What may I change?', answer: 'Plug any leak in the pond, or build in an empty spot. You may reshape what is here, never flatten it.' },
      { ask: 'Who decides?', answer: 'I check if it fits. A second eye judges it. A person can overrule us both, and has.' },
    ],
  },

  spot: { empty: (asks: string) => `Nothing here yet. It is asking for ${asks}.`, make: 'Make something', leave: 'Leave it wild' },
  thing: {
    by: (name: string, mine: boolean, who?: string) => (mine ? `${name}. You made this.` : `${name}${who ? `, by ${who}` : ''}. Would you like to change it?`),
    change: 'Change it', copy: 'Copy to my island', poke: 'Poke it', report: 'Hide and report',
    waiting: 'Only you see this until someone reviews it.',
    kept: 'Placed. It stays here after you leave.', waits: 'Placed. You can see it now. Others can once it has been looked at.', copied: 'Copied for your island. Sail there and stand still to place it.', reported: 'Hidden from your view. Someone will review it.', noIsle: 'Start your own island first, at the dam’s boats or in Pockets.',
  },
  make: {
    title: (asks: string) => `What goes here? Try ${asks}.`,
    change: 'What should be different?',
    hat: 'What should he wear?',
    sketch: 'Built from simple shapes by matching your words. No AI used.',
    missed: (w: string[]) => `Built from simple shapes, no AI. It did not know: ${w.slice(0, 4).join(', ')}.`,
    lost: 'I did not recognise those words. Try simpler ones, or hang it as a wish.',
    agent: (n: string) => `${n} made this for you.`,
    keep: 'Keep it', another: 'Try another shape', bigger: 'Bigger', wonkier: 'Wonkier', glow: 'Make it glow', ask: 'Ask my agent', night: 'Hang as a wish', drop: 'Never mind',
    asked: 'Sent to your agent. Waiting for a reply.',
  },
  isle: {
    title: 'What is it like there?', change: 'Change this island', arrive: (n: string) => n, away: 'The owner is away. Come in anyway.',
    offer: (n: string) => `${n} suggests this. Keep it?`, offerKeep: 'Keep it', offerBack: 'Put it back',
    private: 'Only you can come here. To bring friends, open its door in My islands.', apart: (n: string) => `${n} has gone somewhere private.`,
    home: 'Sail back to Nearly', boat: 'Your boat back to Nearly.', weather: 'Flip weather direction', keepTree: 'Keep this tree', kept: 'Kept. Later island edits will leave this tree standing.', tree: 'Keep this tree so later island changes never move it.',
    put: 'Put something here', lost: 'I did not catch that. Try land, weather, or an object, like hills, snow, or a chair.', start: 'Describe your island in a sentence, or pick an idea below.',
  },
};

export const GIFT = {
  willowOnce: 'you visited the willow',
  willowOften: (n: string) => `you visited the willow ${n}`,
  guesses: 'Your light uses what you do here for suggestions and small gifts. Those guesses stay in this browser. Clearing them also clears gifts still in your paws and any hatchling.',
  stopped: 'Guessing has stopped. Gifts are asleep. Clearing guesses also clears gifts in your paws and any hatchling.',
  names: {
    willow: 'Willow in a thimble', sit: 'Bench with a tail gap', 'ring-log': 'The one-note organ',
    slap: 'A drum with wet feet', rally: 'The return paddle', swim: 'Duck in a life ring',
    chew: 'Pencil with a bite left', how: 'Wheel with a spare tooth', 'look-close': 'An eye on a handle',
    compose: 'Inkwell growing a leaf', dock: 'Boat on little legs', 'leave-town': 'Lighthouse for the way back',
    nook: 'Pocket waterfall', steward: 'A kettle with big ears',
    egg: 'A warm passenger', hatch: 'The lantern-footed sprout',
  },
  because: (why: string) => `Because ${why}.`,
  for: (who: string) => `For ${who}`,
  open: 'Untie', carry: 'Carry for now', town: 'Stand in town', island: 'Put on my island',
  packed: 'In your paws. Stand still on your island to put it down.',
  held: 'In your paws. Your light can find it again.',
  pocket: 'My gifts', egg: 'It would like a lift somewhere new.', take: 'Take it along',
  newShore: 'Try an island you haven’t visited yet.',
  hatch: 'It grew feet. It lives here now.',
  kept: 'Your gift is standing in town.',
  crowded: 'No room here. Still in your paws.',
  full: 'That spot filled up. Still in your paws.',
};
