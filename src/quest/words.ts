// Every word of the valley's small stories that is not in a file in world/quests: buttons, the book, the map and what things say when they go wrong.
// Plain first: what is this, what can I do, what happens then.
import type { Oops } from '../../shared/quest-room.ts';

export const BOOK_WORDS = {
  title: 'Valley book', map: 'Open the map',
  tabs: { todo: 'To do', know: 'What I know', been: 'Been there', pocket: 'Pocket' },
  empty: {
    todo: 'Nothing open. Walk out through the south gate and see who needs a paw.',
    know: 'Nothing written yet. Look closely out in the valley.',
    been: 'Only town so far. The valley begins at the south gate.',
    pocket: 'Empty. Help somebody out and see what they give you.',
  },
  step: (n: number, of: number) => (of === 1 ? 'one thing to do' : `step ${n} of ${of}`),
  aside: 'Put aside. Everything you did is still done.',
  follow: 'Lead me there', following: 'Your light leads you', pickUp: 'Pick it up again', drop: 'Let it go',
  clues: (n: number) => (n >= 7 ? 'Seven of seven. You know all of it.' : n >= 5 ? `${n} of seven. That is enough. Go and listen to the great tree.` : `${n} of seven things about the night the lake went.`),
  pocketHow: 'Wear one if you like. The line under it is what people may say about you.',
  wear: 'Wear it', takeOff: 'Put it back', show: 'Show the line with my name', shown: 'Shown with your name',
  they: (saying: string) => `They say you ${saying}.`,
};
export const MAP_WORDS = {
  title: 'Valley map', you: 'You', closer: 'Closer', further: 'Further away', go: 'Lead me there', drawing: 'Drawing it. One moment.',
  how: 'Yellow is what people made. Tap a place and your light leads you there. Clouds are where you have not been.',
  unseen: 'You have not been here yet.', ask: 'Somebody here needs a paw.', done: 'You helped here.', town: 'Nearly', townWhat: 'Home. The pond is in the middle of it.', home: 'Your home', homeWhat: 'Your own plot.', friend: 'A beaver, right now.', me: 'This is you.',
  slingWhat: 'A bent tree. Sit in the nest and it throws you there.',
};
export const Q = {
  /** Said once by the light at a newcomer's shoulder, after the pond has thrown them and they stand still. Then it flies ahead. */
  valley: 'There is a whole valley behind the south gate. Somebody out there is knocking under a bridge. Come, I will show you.',
  yes: 'I\u2019ll do it', again: 'Do it again', no: 'Not now', carryOn: 'Carry on',
  /** The peg and the key. */
  mapPeg: 'Map (M)', bookKey: 'Valley book (J)',
  opened: (name: string) => `${name}. It is in your valley book.`, aside: (name: string) => `${name} is put aside for now. Nothing of it is lost.`,
  got: (name: string) => `In your pocket: ${name}.`, clue: 'New in What I know.', enough: 'You know enough now. Go and put your ear to the great tree in town.',
  helped: (name: string) => `${name} lent a paw. It counts for both of you.`,
  /** Taking hold of things. */
  sofa: { text: 'The sofa', small: (n: number) => (n === 0 ? 'It would like to see the view from the top.' : n === 1 ? 'One beaver has moved it this far. Their name is under the cushion.' : `${n} beavers have moved it this far. Their names are under the cushion.`), push: 'Push it', end: 'Take the other end', sit: 'Sit on it', under: 'Look under the cushion', names: (names: string[]) => `Carved under the cushion: ${names.join(', ')}.`, none: 'Nothing is carved here yet. The first one could be you.', go: 'Push off, down the mountain', up: 'Get up' },
  take: { bowl: 'Pick up the bowl', oar: 'Take the oar', thing: 'Pick it up', torch: 'Light a stick', clay: 'Press your teeth in it' },
  down: 'Put it down', letGo: 'Let go', shield: 'Shield the flame', slapIt: 'Slap it', slapUp: (name: string) => `Slap ${name} up`,
  names: { agnes: 'Agnes', nibs: 'Nibs', otis: 'Otis', 'the-sofa': 'the sofa' } as Record<string, string>,
  fire: { text: 'A fire', small: 'A stick lit here burns as far as you can keep it dry and out of the wind.', lit: (name: string) => `${name} is still burning up on Whitetooth.` },
  sit: 'Sit down', fish: 'Sit down and fish', lie: 'Lie down flat', listen: 'Put your ear to it', bucket: 'Put the bucket on', chew: 'Chew a log', stand: 'Stand it beside him', standText: 'There is room for your log beside Burt.', logs: 'Loose logs. Burt hums flat, and so could these.',
  spring: 'A springy stump. Hop on it and it throws you. Then open your leaf and steer.',
  look: 'Look closer',
  aimKeys: 'Hold F. The dots show where it goes. A and D turn. Let go when they end where you want.', aimTouch: 'Hold the tail button. The dots show where it goes. Turn with your left thumb. Let go when they end where you want.',
  pushKeys: 'It goes where you push it. F lets go. A charged tail beside it is faster.', pushTouch: 'It goes where you push it. The round button lets go. A charged tail beside it is faster.',
  bowlHow: 'The water swings while you walk. Stop for a moment when it does.', torchHow: 'Water, a hard fall and the snow wind put it out. Hold the tail to shield it.', torchTouch: 'Water, a hard fall and the snow wind put it out. Hold the round button to shield it.',
  hum: { low: 'too low', high: 'too high' }, humNow: 'Rub the middle thinner until the mark sits on Burt.', fits: 'That is Burt’s note. Keep it.', carryLog: 'Carry it to the stumps beside Burt.',
  shells: 'River mussels, lying in the grass. The river is a long way down there.', giant: 'A giant animal, carved long ago. It is eating water weed. No teeth marks on any wood.', drinking: 'You can just hear it from here. A slow, steady pull, a long way north. Like something drinking.', echoDay: 'It is too loud by day. Come back on a still night.',
  noteLeft: (name: string) => (name === 'Old Plonk' ? 'A note on the chair: \u201CI knocked first. I am made of wood, so it was easy. Old Plonk.\u201D' : `A warm chair, and a note: \u201CMy knock. ${name}.\u201D`),
  springboard: 'Whoa.', lamp: (name: string) => `The lamp is lit. ${name} brought the flame.`,
  gust: 'Here it comes. Shield it!', lakeSoon: '',
  dam: (n: number) => `${n} of 52 logs.`,
};
/** What a thing says when something happens to it. By kind of thing, then by what happened. Several lines take turns. */
export const SAYS: Readonly<Partial<Record<string, Partial<Record<Oops | 'take' | 'fly' | 'high' | 'land' | 'put' | 'slow' | 'ride' | 'top' | 'inside', readonly string[]>>>>> = {
  'the-sofa': {
    take: ['Mind the arm. That is my good arm.', 'Uphill, please. I have seen down.', 'Bend your knees. I cannot, I am a sofa.'], fly: ['Wheeee. I mean, how undignified.', 'My springs!', 'Do that again. Purely for the mountain.'], land: ['Oof. Was that a rock?', 'Something of mine is still up there.', 'I felt that in every cushion.'], put: ['Fine. Leave me here. I like it here.', 'I will wait. Somebody always comes.'],
    far: ['One at a time! I am not elastic!'], ride: ['Hold on to a cushion. Not that one.', 'WHEEEEEE.'], wet: ['I am a sofa, not a boat.'], back: ['Somebody kind fished me out. I smell of pond.'], top: ['Oh.', 'So that is what is behind the wall.'],
  },
  'fish-bowl': { take: ['Careful. This is my whole house.', 'You walk like a wet boot. Carry on.'], spill: ['That was my living room!', 'My pond went over your ear.', 'I had a shell in that corner.', 'Knees! You have knees! Use them!'], spring: ['Aah. Fresh.', 'That is better. It tastes of stone.'], slow: ['It is swinging. Stand still a moment.', 'Whoa. Stop. Breathe.'], high: ['Is that the ground? It looks better from here.', 'I have never been this dry and this high.'], put: ['Good view. Bad pond. Good view.'], back: ['And home again.'] },
  agnes: { fly: ['Tart first!'], high: ['I can see my house.'], land: ['The tart is fine. I am in the hedge.'], back: ['Again, please. Higher.'], inside: ['Lovely! Nobody look at the ceiling.'] },
  nibs: { fly: ['WHEEEEEE!'], high: ['I can smell the pie!'], land: ['I bounced! Did you see me bounce?'], back: ['Again again again.'], inside: ['PIE!'] },
  otis: { fly: ['Oh, this is nice.'], high: ['Good evening, cloud.', 'I have never been in such a hurry in my life.', 'I can see the week after next from up here.'], land: ['Grass. I know grass.'], back: ['No rush.'], inside: ['Exactly on the cushion. I aimed.'] },
  torch: { out: ['Pff.'], gust: ['Pfffff.'], lit: ['It burns again.'], wet: ['Fsss.'] },
};
export const LOG_WORDS = {
  ask: 'A log, waiting for somebody to ride it down to the hole in the Old Dam. It stays there for good, with your name on it.', askFull: 'The Old Dam is whole. You can still ride this one, just for the way down.', enough: 'That was three today. The rest are for somebody else. Come back tomorrow.', again: 'Your log. It has waited for you.',
  on: 'Climb on', later: 'Not now', getOff: 'Get off', toDam: 'to the dam', howKeys: 'A and D lean. Space hops over stones.', howTouch: 'Lean with the stick. The arrow hops over stones.',
  off: 'Splash. The log waits right here. Climb on again.', dam: (n: number) => (n >= 52 ? 'All 52 logs are in.' : `${n} of 52 logs are in the dam.`), count: (n: number) => `${n} of 52 logs`, whole: 'The Old Dam is whole', first: 'The first one could be yours', last: (name: string) => `Last one: ${name}`, names: (names: string[]) => `Brought by ${names.join(', ')}.`, where: 'They come down Red Creek. The next one waits at the top.',
  lake: 'The last log is in. The old lake is coming back, for everybody. It takes its time. Not all of it: the town stands in the rest.',
} as const;
/** Said during the small shows. In the race, 1 is Gert and 0 is Dot. */
export const SHOW_WORDS = {
  race: [[0, 'Go. I mean: still going.'], [1, 'Nice twig. Is that birch?'], [0, 'Do not answer her.'], [1, 'Hold on. Have you met my aunt?'], [0, 'I can taste the finish.'], [1, 'She has a boat. Well, a leaf.'], [0, 'Forty millimetres!'], [1, 'Oh! Are we still racing?']] as readonly (readonly [number, string])[],
  moose: ['Sorry. Sorry. Excuse my hoof.', 'Is this your ear? Sorry.', 'Almost done. Sorry.'], belly: 'Belly first', holdOn: 'Hold on', snore: 'Hhhhh\u2014WOOOSH.', feet: 'fast feet', toad: 'Hmph. Who weighs that much?',
} as const;
