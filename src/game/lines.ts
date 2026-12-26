// Lines the game itself says. The rest of the words on screen live in src/ui/words.ts. Both are meant to be rewritten.
// Rules: plain first. Say what a thing is, what you can do with it and what happens then, in words a ten-year-old knows. Short and warm. No riddles, and no joke that has to be understood before you know what to do. True, always.
export const lines = {
  /** The gate: while the town loads, once it is ready, and if they pressed too early. */
  hold: 'Loading',
  letGo: 'Let go',
  nearly: 'Almost ready',
  slipIn: 'Skip the ride',
  slap: 'Slap',
  slapDry: 'Slap',
  flop: {
    dusk: 'Best flops at the Dusk Bell',
    action: 'Belly flop',
    start: 'This way up to\nthe diving board',
    jump: 'Jump into the pond.\nLand on your belly.',
    tonight: 'Best belly flops today',
    empty: 'No jumps yet today.\nClimb the mushrooms on the tree\nand jump off the diving board.',
    judges: ['Bramble', 'Old Plonk', 'Frog'],
  },
  notNow: 'Not now',
  madeIt: 'Your log stays here now. You find everything you made under Pockets, then Build something.',
  /** The first thing somebody is asked, once. */
  looks: { text: (n: string) => `You are ${n}.`, small: 'You can change your name, your colours and your hat. Later too: Pockets, then My name and looks.', yes: 'Change my looks', no: 'Fine like this' },
  sit: 'Sit down',
  pick: 'Pick it up',
  how: 'How does this work?',

  log: { bump: 'A log for the pond.', text: 'Logs for the pond.', small: 'The pond has gaps where water leaks out. Chew a log into shape and put it in a gap. It stops the leak, and it plays a note whenever a wave goes by.', chew: 'Chew a log',
    putDown: 'Put the log down', down: 'You put your log down. Go up to it to pick it up again.', mine: 'Your log.' },
  rub: 'Drag across the log to chew it. The shape makes the note: thin in the middle is low, thin at the ends is high.',
  thatsIt: 'Done chewing',
  usePlain: 'or use it as it is',
  carry: 'Now carry it to a gap at the edge of the pond.',
  logKept: (n: number) => `That is log number ${n}, and it is yours. It plays whenever a wave crosses the pond.`,
  raised: 'All 14 gaps are filled. The logs go up to help hold the tree, and the pond starts again.',

  gap: {
    offer: (n: string, slot: number) => `${n} made a log for gap ${slot}. Put it in?`, offerKeep: 'Put it in',
    open: 'A gap in the edge of the pond. Water is leaking out.',
    shove: 'Put my log here',
    yours: 'This gap belongs to your log across the pond. Somebody else has to fill it. Then the two logs sound together.',
    send: 'Invite a friend',
    leave: 'Leave it for someone',
    message: "I put a log in the pond in Nearly, and only somebody else can fill the gap across from it. Come and help?",
  },
  rim: { river: 'This log was here from the start. It plays a note when a wave goes by.', mine: 'Your log. It plays a note when a wave goes by.', theirs: (who?: string) => `${who ?? 'Somebody'} made this log. It plays a note when a wave goes by.`, ring: 'Hear its note' },

  perch: { text: 'The small light next to you can be your own AI agent.', small: 'Works with Claude Code, Codex, or other AI tools. Runs on your account, not ours.', connect: 'Invite my AI agent', fine: 'Keep the town light' },
  /** Your own small light. Without an agent it is a guide with a list, and never pretends to be more. */
  light: {
    hello: 'I am your guide light. I can show you around.',
    text: 'Shall I show you a place?', small: 'I am a small script, not an AI. If you have your own AI agent, it can take my place.',
    show: 'Show me a place', invite: 'Invite my AI agent', guesses: 'What have you noticed?', hush: 'Never mind',
    again: 'You have seen all the places I know. I will start again from the first.',
  },
  /** Where it leads, nearest things first. The names are places in src/play/nudges.ts. */
  sights: [
    ['far stump', 'This way. Slap your tail on this stump and the wave crosses back to the other one.'], ['wish-tree', 'This way. At the wish tree you can write down what you would like to see here.'], ['nook', 'This way. There is a bench behind one of the waterfalls.'],
    ['workshop', 'This way. This is the town workshop.'], ['bite', 'Up we go. This is where the beavers stopped chewing the tree.'], ['dock', 'Up we go. The boats to the islands leave from here.'],
    ['high board', 'Up we go. This is the diving board. Jump into the pond and land on your belly.'], ['willow', 'This way. A quiet place by the water.'], ['steward', 'This way. This is Bramble. She can tell you how the town works.'],
  ] as const,
  agent: { talk: (n: string) => `Talk to ${n}`, only: (n: string) => `Only ${n} sees what you write here.`, here: (n: string) => `${n} is now the light at your shoulder.`, home: 'Sent home. It can no longer see or do anything here.', of: (n: string, who: string) => `${n}, ${who}’s agent` },

  wish: { sign: 'Wish tree\nMake a wish here', text: 'This is the wish tree. Write down something you would like to see in this world.', small: 'Every wish gets read. Some of them may be in the next update.', make: 'Make a wish', read: 'See my wishes', hung: 'Your wish is on the tree. Whoever looks after the town can read it. Other visitors cannot.', shared: 'Your wish is on the tree. After a quick check others can read it too, and say that they want it as well.', title: 'What would you like to see in this world?' },
  fire: { text: 'You can sit by the fire.' },
  nook: { text: 'A bench behind the waterfall. You can sit here.' },
  dock: { text: 'Boats leave from here. You can make your own island, or visit somebody else’s.', start: 'Start an island', mine: 'Sail to my island', look: 'Visit other islands' },
  /** Real people, so real words: who they are, that they are friends, and that this is not theirs. */
  friends: {
    arms: [['Hamburg', 'AI Beavers, friends'], ['The islands', 'yours included'], ['The sea', 'eventually']] as const,
    text: 'Hamburg. The AI Beavers meet there and build things together.', small: 'Real people, and friends of this town. Nearly is not their official project.',
    go: 'Visit their page', url: 'https://ai-beavers.com/',
  },
  gate: { text: 'The top of the water slide into town.', ride: 'Slide down again' },
  plonk: { text: (hat: string | null) => (hat ? `This is Old Plonk, a wooden beaver. He is wearing: ${hat.toLowerCase()}.` : 'This is Old Plonk, a wooden beaver. He has no hat.'), make: 'Make him a hat', leave: 'Not now' },

  person: { near: (n: string) => n, paw: 'Hold out a paw', say: 'Say something', offered: 'You held out a paw. If they take it, you walk together.', paws: (n: string) => `${n} holds out a paw. Take it?`, go: 'Take their paw', after: 'Sail after them', sailed: (n: string, isle?: string) => `${n} has sailed to ${isle ? isle : 'an island'}.`, together: (n: string) => `${n} is following you. Lead the way.` },
  invite: 'Come visit Nearly and slap the pond with me.',
  copied: { friend: 'Link copied. Send it so they land in your pond.', key: 'Private link copied. Keep it to yourself; it opens your beaver anywhere.', invitation: 'Invite copied. Paste it into your AI agent.', gap: 'Link copied. Only someone else can plug that gap.' } as Record<'friend' | 'key' | 'invitation' | 'gap', string>,
  company: { alone: 'Playing alone. What you make stays in this browser.', lost: 'Lost connection to the town. Trying again.', justYou: 'Only you right now.', others: (n: number) => (n === 1 ? 'One other beaver is here.' : `${n} other beavers are here.`) },

  bramble: {
    hello: 'This is Bramble. She looks after the town. You can ask her how things work.',
    asks: [
      { ask: 'What is this place?', answer: 'A town under a giant tree. Beavers almost chewed the tree down, then stopped. The town is what holds it up. Everybody who comes here can add something.' },
      { ask: 'What can I do here?', answer: 'Make something for an empty spot. Put a log in the pond. Make a wish at the wish tree. Or start your own island from the dock.' },
      { ask: 'Who decides what stays?', answer: 'Small things go up right away if they pass a few checks. If something is unusual, a person looks at it first.' },
    ],
  },

  spot: { empty: (asks: string) => `An empty spot. You can make something for it. One idea: ${asks}.`, make: 'Make something', leave: 'Not now' },
  thing: {
    by: (name: string, mine: boolean, who?: string) => (mine ? `${name}. You made this.` : `${name}${who ? `, by ${who}` : ''}.`),
    change: 'Change it', copy: 'Copy to my island', poke: 'Poke it', report: 'Hide and report',
    waiting: 'Only you see this until it is checked.',
    kept: 'Placed. It stays here after you leave.', waits: 'Placed. You can see it now. Others can once it is checked.', copied: 'Copied for your island. Sail there and stand still to place it.', reported: 'Hidden from you. Sent for a second look.', noIsle: 'Start an island first, at the dock or in Pockets.',
  },
  make: {
    title: (asks: string) => `What do you want to make? One idea: ${asks}.`,
    change: 'What should be different?',
    hat: 'What should he wear?',
    sketch: 'Built from simple shapes by matching your words. No AI used.',
    missed: (w: string[]) => `Built from simple shapes, no AI. It did not know: ${w.slice(0, 4).join(', ')}.`,
    lost: 'I do not know those words yet. Try simpler ones, or put it on the wish tree.',
    agent: (n: string) => `${n} made this for you.`,
    keep: 'Keep it', another: 'Try another shape', bigger: 'Bigger', wonkier: 'More crooked', glow: 'Make it glow', ask: 'Ask my agent', night: 'Put it on the wish tree', drop: 'Never mind',
    asked: 'Sent to your agent. Waiting for a reply.',
  },
  isle: {
    title: 'What is it like there?', change: 'Change this island', arrive: (n: string) => n, away: 'The owner is away. Come in anyway.',
    offer: (n: string) => `${n} suggests this. Keep it?`, offerKeep: 'Keep it', offerBack: 'Put it back',
    private: 'Only you can come here. To bring friends, open its door in My islands.', apart: (n: string) => `${n} has gone somewhere private.`,
    home: 'Sail back to Nearly', boat: 'Your boat back to Nearly.', weather: 'Flip the weather', keepTree: 'Keep this tree', kept: 'Kept. Later island edits will leave this tree standing.', tree: 'Pin this tree? Later edits will leave it standing.',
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
  newShore: 'Try an island you have not visited yet.',
  hatch: 'It hatched. It lives here now.',
  kept: 'Your gift is standing in town.',
  crowded: 'No room here. Still in your paws.',
  full: 'That spot filled up. Still in your paws.',
};
