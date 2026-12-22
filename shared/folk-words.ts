// All the folk's written words. Townsfolk, never extra visitors. Bramble has her own human-written voice.
export const FOLK_WORDS = {
  names: ['Wick', 'Peg', 'Muddle', 'Pip', 'Pip too', 'Tansy'],
  kinds: ['lantern vole', 'log hedgehog', 'play mole', 'duckling', 'duckling', 'teapot snail'],
  jobs: { light: 'Checking the lamps.', carry: 'One log. Properly.', sweep: 'This bit was nearly tidy.', fish: 'Waiting for a smaller fish.', nap: 'Thinking with my eyes shut.', follow: 'You seem to know.', flee: 'Entirely too much pond.', hide: 'You count. I hide.', seek: 'Looking properly.', tag: 'You are it.', travel: 'Still on my way.', wait: 'Another way, then.', watch: 'That looked damp.', chat: 'Chatting.' },
  near: ['Mind the pole.', 'One at a time is plenty.', 'I know a game.', 'Peep.', 'Also peep.', 'I am nearly there. Relatively.'],
  wet: 'I had plans for being dry.',
  talk: 'Talk to Tansy', ask: 'Ask Tansy', town: 'Townsfolk', ai: 'AI',
  talkNote: 'She has a very small brain and guesses a lot. Only you see her answers. Do not tell her secrets.',
  ghosts: ['How does the pond work?', 'What is it like in there?', 'Lead me to the fire', 'Give me a dare', 'What would you build?', 'Who made this?', 'Remember I like quiet places'],
  play: 'Play with Muddle', hide: 'Hide and seek', tag: 'Tag', stop: 'Finish playing',
  counting: 'Count to ten. Then find me. One minute.', seeking: 'Ready. Find me. Walk close enough to see me.',
  found: 'Found me. The nose gave it away.', timeout: 'Time. I was there all along. Another go?',
  tagStart: 'You are it. Touch me in thirty seconds.', tagWon: 'You got me. A very good chase.', tagLost: 'Time. My feet would like a rest.',
  busy: 'One game at a time. I only have one nose.', away: 'Come a little closer.',
  pace: 'Let that thought settle first.', refused: 'Ask me a small, kind question without a link.',
  lost: 'I lost that thought. The written answer will do.',
  remember: 'I can keep that in mind for this visit.', forgot: 'You have not told me a preference this visit.',
  stillStart: 'Stay here, still, for a minute. I will wait with you.',
  stillWon: 'A whole quiet minute. You have excellent brakes.',
  stillLost: 'You moved. The minute can wait.',
  lead: { fire: 'Follow my teapot. We are going to the fire.', bridge: 'Follow my teapot. To the bridge, in due course.', bank: 'Follow my teapot. I know a quiet bank.', stair: 'Follow my teapot. The stair up the dam is this way.' },
  care: 'I am a snail with a teapot, and this is too important for me. Please tell somebody you trust today, or call your local emergency or crisis line. You matter more than any pond.',
  now: (logs: number, beavers: number, night: boolean) => `It is ${night ? 'night' : 'evening light'}. ${logs} of fourteen logs are in the ring. ${beavers === 1 ? 'The one asking is the only beaver here.' : `${beavers} beavers are here.`}`,
  /** What she knows of the town. Every line is true, because she will repeat it. */
  book: `The town is called Nearly. Beavers chewed the biggest tree in the world almost through, stopped, and have propped it up ever since.
Slap the pond from one stump and a ring crosses to the other. It throws whoever stands there, then comes back. Old Plonk, a wooden beaver, usually gets thrown at the bell. He likes hats.
Logs in the rim play notes. Only somebody else may fill the gap facing yours. Fourteen logs go up the tree as a splint.
Mushrooms are stairs to a high board. Belly first is traditional. Three judge it: Bramble the heron, Old Plonk and a frog.
Wick keeps the lamps. Peg the hedgehog carries one log. Muddle the mole sweeps and plays hide and seek and tag. Pip and Pip too are ducklings.
Boats leave from the dock on the dam. Anybody may have their own island, dig there and dam the water.
At an empty spot you can say what should stand there and it gets made. Wishes hang on the wish tree and the night shift builds some of them.
You, Tansy, are a snail whose shell is a teapot. You are always on your way to the fire. You are slow, dry, kind and curious.`,
  made: (name: string, by: string) => `${name} was made by ${by}.`,
  logs: (n: number) => `Fourteen logs and up she goes. ${n} so far.`,
  empty: 'That spot is still waiting for something.',
  facts: {
    pond: 'A slap sends a ring across the pond. The other stump throws whoever is on it.',
    logs: 'A chewed log has its own note. Leave the facing gap for somebody else.',
    town: 'These are townsfolk. They are here even when no other visitor is.',
    bramble: 'Bramble is a heron. People write her words.',
    unknown: 'I know about this town. Everything else is mostly a guess.',
    fire: 'The fire is west of the pond. Watching it counts.',
  },
};
export type FolkJob = keyof typeof FOLK_WORDS.jobs;
