// Lines the game itself says. The rest of the words on screen live in src/ui/words.ts. Both are meant to be rewritten.
// Rules: short, warm, dry. True, always. No exclamation marks unless a beaver would shout.
export const lines = {
  hold: 'Hold',
  letGo: 'Now let go',
  nearly: 'Nearly',
  slipIn: 'Slip in quietly',
  slap: 'Slap',
  slapDry: 'Hop or slap',
  notNow: 'Not now',
  sit: 'Sit a while',
  pick: 'This one',
  how: 'How does this work?',

  log: { bump: 'Something bumps your foot. A log. It would like to be bitten.', text: 'Spare logs. They would like to be bitten.', small: 'There is a hole in the song exactly this size.', chew: 'Chew it' },
  rub: 'Rub the wood. Thin the middle and it sings lower. Thin the ends and it climbs.',
  thatsIt: "That's it",
  usePlain: 'or leave it plain',
  carry: 'Carry it to a leak in the rim.',
  logKept: (n: number) => `Log ${n}. Yours. Every wave anyone makes will ring it.`,
  raised: 'Fourteen logs. Up they go, to hold the tree.',

  gap: {
    open: 'Water is getting out.',
    shove: 'Shove it in',
    yours: 'This one sounds with yours, so you may not fill it.',
    send: 'Send it to a friend',
    leave: 'Leave it for someone',
    message: "I made a leak and I'm not allowed to fix it. Can you?",
  },
  rim: { river: 'This one came with the tree.', mine: 'Yours. Those are your teeth.', theirs: (who?: string) => (who ? `${who} chewed this.` : 'Somebody chewed this.'), ring: 'Knock on it' },

  perch: { text: 'This light could be your own agent.', small: 'Claude Code, Codex or anything that can open a web address. It runs on your plan, not ours.', connect: 'Connect mine', fine: "It's fine as it is" },
  light: { hello: 'I live here. I can show you things, or I can hush.' },
  agent: { talk: (n: string) => `Talk to ${n}`, only: (n: string) => `Only ${n} hears this.`, here: (n: string) => `${n} has landed on your shoulder.`, home: 'Sent home. It can no longer see or do anything here.', of: (n: string, who: string) => `${n}, ${who}'s agent` },

  wish: { text: 'Wishes hang here until somebody builds them.', make: 'Hang a wish', read: 'What became of them?', hung: 'Hung. If somebody builds it, your mark goes on it. Whoever builds here at night can read it.', title: 'What is this town missing?' },
  fire: { text: 'Room by the fire.' },
  nook: { text: 'Nothing to do here.' },
  dock: { text: 'The boats know the way to other places.', start: 'Start my own island', mine: 'Sail to my island', look: 'Who is out there?' },
  gate: { text: 'The lake leans on this log all day.', ride: 'Hold it back again' },
  plonk: { text: (hat: string | null) => (hat ? `Old Plonk, today in: ${hat.toLowerCase()}.` : 'Old Plonk would like a hat.'), make: 'Make him one', leave: 'Leave him be' },

  person: { near: (n: string) => n, paw: 'Hold out a paw', say: 'Say something', offered: 'You hold out a paw.', paws: (n: string) => `${n} holds out a paw. Come with me?`, go: 'Go with them', after: 'Sail after them', sailed: (n: string, isle?: string) => `${n} has sailed to ${isle ? isle : 'an island'}.`, together: (n: string) => `${n} is coming with you. Lead on.` },
  invite: 'Come and slap a pond with me.',
  copied: { friend: 'Copied. They will land beside you.', key: 'Copied. Only for you: it opens your beaver anywhere.', invitation: 'Copied. Paste it to your agent.', gap: 'Copied. Only they can fix it.' } as Record<'friend' | 'key' | 'invitation' | 'gap', string>,
  company: { alone: 'Playing alone. What you make is kept in this browser.', lost: 'The town went quiet. Trying the door again.', justYou: 'Just you right now.', others: (n: number) => (n === 1 ? 'One other beaver is here.' : `${n} other beavers are here.`) },

  bramble: {
    hello: 'Bramble measures things. She has already measured you.',
    asks: [
      { ask: 'What is this place?', answer: 'Beavers chewed that tree nearly through, then stopped. We have been holding it up since. Nobody will say whose idea it was.' },
      { ask: 'What may I change?', answer: 'Anything that leaks is asking. You may not flatten what someone else made. You may put something better beside it.' },
      { ask: 'Who decides?', answer: 'I measure. Someone who is not me looks at it. A person can overrule us both, and has.' },
    ],
  },

  spot: { empty: (asks: string) => `Nothing here yet. It is asking for ${asks}.`, make: 'Make something', leave: 'Leave it wild' },
  thing: {
    by: (name: string, mine: boolean, who?: string) => (mine ? `${name}. You made this.` : `${name}${who ? `, by ${who}` : ''}. Would you like to change it?`),
    change: 'Change it', copy: 'Take a copy home', poke: 'Poke it', report: 'This should not be here',
    waiting: 'Only you can see it until it has been looked at.',
    kept: 'Kept. It stays when you go.', copied: 'Folded up and in your satchel, for your island.', reported: 'Gone from your sight. Someone will look at it.', noIsle: 'You need an island to put it on. The boats are up on the dam.',
  },
  make: {
    title: (asks: string) => `Something here. It is asking for ${asks}.`,
    change: 'What should be different?',
    hat: 'What should he wear?',
    sketch: 'A quick sketch from parts. No AI was used.',
    missed: (w: string[]) => `A quick sketch from parts. It did not understand: ${w.slice(0, 4).join(', ')}.`,
    lost: "I can't sketch that one yet. Say it plainer, or leave the words for tonight.",
    agent: (n: string) => `${n} made this for you.`,
    keep: 'Keep it', another: 'Another like this', bigger: 'Bigger', wonkier: 'Wonkier', glow: 'Make it glow', ask: 'Ask my agent', night: 'Leave the words for tonight', drop: 'Put it back',
    asked: 'Your agent is thinking about it.',
  },
  isle: {
    title: 'What is it like there?', change: 'What should be different here?', arrive: (n: string) => n, away: 'The owner is away. Come in anyway.',
    home: 'Sail back to Nearly', boat: 'The boat will wait.', weather: 'Turn the weather round', keepTree: 'Keep this tree', kept: 'Kept. Nothing you ask for will move it.', tree: 'You could ask for anything here and keep only this.',
    put: 'Put something here', lost: 'I could not picture that. Try a place, a weather, or one odd thing.', start: 'Your island. Say what it is like, or pick one and argue with it.',
  },
};
