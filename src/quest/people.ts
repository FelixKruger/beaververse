// What the people of the valley say while you stand beside them, and what they say to a tail. Plain, short, warm and true.
export interface Folk { name: string; idle: readonly string[]; slap: string }
export const FOLK: Readonly<Record<string, Folk>> = {
  scarecrow: { name: 'Bale', idle: ['A crow sat on my hat yesterday. Too hoarse to shoo it.', 'Good straw is rare. Damp straw smells like turnip soup.', 'My nose is a carrot and somehow it still runs.'], slap: 'Easy! You nearly shook my straw out.' },
  'flat-frog': { name: 'Burt', idle: ['Bwaaap. Hear that? Round as a plum.', 'The others are sharp. Every single one.', 'Learned this note from a leaky pail. Best teacher I had.'], slap: 'Oi. Do not clap during my warm-up.' },
  'marsh-frogs': { name: 'The Marsh Frogs', idle: ['He has sung that same note since Tuesday.', 'Tell him he is flat and he only sings louder.', 'Match him instead. Two flat logs make it a chord.'], slap: 'Shh! Splash and he starts the verse over.' },
  'boat-owner': { name: 'Walter', idle: ['The knot holds. That is what matters on a boat.', 'Low tide just lasts a bit longer these days.', 'Fine view from the bow. Straight toward the big tree.'], slap: 'Steady there. You are rocking the hull.' },
  'upside-down-cousin': { name: 'Tumble', idle: ['The plans were fine. I just held them upside down.', 'Hard to stir soup when the pot sits on the ceiling.', 'Muddle calls it charming. Muddle does not climb for milk.'], slap: 'Just like that! Only aim higher for the guests.' },
  'dinner-hedgehog': { name: 'Agnes', idle: ['I brought pear tart. Keep it out of the hedge.', 'Tumble said high steps. He did not say roof.', 'Prickles tucked. Give me a clean lift.'], slap: 'Warming up? Let me hold my hat first.' },
  'dinner-vole': { name: 'Nibs', idle: ['I smell turnip pie from down here. Launch me.', 'Do I bounce? I feel bouncy.', 'If I hit the chimney, aim left next time.'], slap: 'Higher! Straight through the door!' },
  'dinner-snail': { name: 'Otis', idle: ['Started walking toward this porch at lunch.', 'Going by air saves my foot.', 'Tumble put a cushion inside. Sounds lovely.'], slap: 'No rush. I am already tucked in.' },
  'lamp-keeper': { name: 'Maren', idle: ['Wind took the lamp at dawn. My flint is wet.', 'When this burns, the whole valley can find home.', 'I never walk down. Belly slide straight for bread.'], slap: 'Easy. Snow slips up here if you thump hard.' },
  'the-sofa': { name: 'The Sofa', idle: ['Forty years facing a wall. I want a view before my springs go.', 'Push the wooden frame. Not the arm.', 'Leave me where you tire. The next beaver takes a turn.'], slap: 'Mind the cushions! Though that gained half a metre.' },
  'bowl-fish': { name: 'Mina', idle: ['You walk like a wet boot. Stay level.', 'I know pond lights. I want the ones in the sky.', 'Spill me and stop at a spring. I am not a pebble.'], slap: 'Not near glass. My whole house went sideways.' },
  'racing-snail-a': { name: 'Dot', idle: ['Started in April. Do not blink now.', 'Eyes on the twig. That is the finish.', 'Gert thinks talk wins races. Watch my dust.'], slap: 'No wind! That counts as pushing!' },
  'racing-snail-b': { name: 'Gert', idle: ['Fine day for a race. Where did you get that scarf?', 'Dot is flying today. Must have eaten moss.', 'Hold on, catch my breath. Have you met my aunt?'], slap: 'What a lovely loud tail. Do that again later.' },
  moose: { name: 'Hector', idle: ['No, after you. I have all evening.', 'Sorry about the antlers. They take up most of the path.', 'You go first. I insist.'], slap: 'Oh, sorry! Hoof in your way? After you.' },
  'stove-toad': { name: 'Hugo', idle: ['Brrrmp. Warm plank.', 'Two beavers? Not enough. Bring a lantern too.', 'Wake me if water shows up.'], slap: 'Hmph. Felt like a gnat.' },
  bees: { name: 'The Swarm', idle: ['We like your pace. Do not spoil it by jogging.', 'The Great Maple has shade. Walk us over, please.', 'Run and we think it is a race. We hate losing.'], slap: 'Starting gun? No? Good. Keep walking.' },
  echo: { name: 'The Echo', idle: ['Hello? Hello-bop. Plain repeats bore me.', 'Give me a real rhythm. Not just thump, thump.', 'Hush here on a still night. Something north sounds like drinking.'], slap: 'Thump... thump-a-tump! Better already.' },
  'badger-painter': { name: 'Bess', idle: ['Trees drop them. I put the red back on.', 'Do not lean on my ladder unless you mean to stay.', 'Pick a wide maple leaf for gliding. Not a wet one.'], slap: 'Oi! Watch the bucket! Want red paws all night?' },
  'snore-vole': { name: 'Midge', idle: ['Hhhhhh—WOOOSH.', 'Mmm... not snoring... who said that...', 'Pull the leaf up. Nose is cold.'], slap: 'Hhh—mmf? Roof fall in? No? Back to sleep.' },
  'ice-fish': { name: 'Rory', idle: ['Hello up there! Everything looks foggy through my roof.', 'Jump higher! My ceiling is thicker than it looks.', 'Two flops on one beat would crack this right open.'], slap: 'Nice buzz! Now land belly first from the rock.' },
  'bath-beaver': { name: 'Gideon', idle: ['Soap ready. Brush ready. Just waiting on a brook.', 'Had a fine stream past my porch once. Dried right up.', 'Tub sits on the wrong side of the dam. Typical.'], slap: 'Mind the enamel! Older than the bridge, this tub.' },
  'drop-wren': { name: 'Cora', idle: ['Sit down. The sky is free.', 'Size has nothing to do with how far a whistle goes.', 'Heard a slap down in the cloud once. Might have been wind.'], slap: 'Not bad! Still quieter than me.' },
};
/** Each of the six, sitting down beside you where nobody hears. Wick, Peg, Muddle, Pip, Pip too, Tansy. */
export const SECRETS: readonly (readonly string[])[] = [
  ['It was me. Well, I held the lantern at the big tree that night.', 'I will not say who chewed. Do not ask.'],
  ['Do not tell Bramble. I took one chip for a chair leg.', 'The whole bite must have started there.'],
  ['It was me! I heard water under the roots and dug straight in.'],
  ['Peep. (Pip points at the bite, then straight at his own bill.)'],
  ['Peep peep. (Pip too puffs up and taps a loose bark chip.)'],
  ['It was me. I heard water inside and licked the trunk all night.', 'Got two centimetres in before sunrise.'],
];
/** The end of the story, one line at a time. */
export const ENDING = { sound: 'Inside the trunk, a slow steady pull. Water climbing to the leaves. The tree is drinking.', lines: [
  "Wick presses his ear to the bark and lowers his lamp. 'That is not a leak.'",
  "Tansy rests her teapot on the wood. 'It is drinking. It was always drinking.'",
  "Muddle blinks round the circle. 'Wait. You were all here that night?'",
  "Peg looks at her feet. 'I thought my chair chip did it.'",
  "Wick clears his throat. 'I only held the lamp. Mostly.'",
  "Tansy's lid rattles once. 'I licked two centimetres. I was very proud.'",
  "Pip looks up at the huge bite, then down at his bill. 'Peep.'",
  "Pip too tries to press a loose bark chip back on. 'Peep peep.'",
  'Nobody says another word. The tree keeps drinking in the dusk.',
  'After a while, Peg walks over and fetches a fresh prop.',
  'She does not lift it alone. She holds the other end out to you.',
  'Wick takes the middle, and for the first time nobody looks away.',
] } as const;
/** The seven clues in your own voice, and the two lines after the story. */
export const KNOWS: Readonly<Record<string, string>> = {
  secrets: 'I sat with all six small folk, and every single one told me they chewed the great tree.',
  shells: 'I found old mussel shells in the Longgrass meadow, far higher than the river.',
  boat: "I sat in Walter's boat fifteen metres up a tree, straight level with the bite in the great tree.",
  jetty: 'I fished off a dry jetty in Redleaf and saw old shells lined up along every trunk at my height.',
  teeth: 'I held my clay bite against the great tree and saw dozens of different ordinary beaver mouths.',
  giant: 'I read a carving by the peak lamp saying the Whitetooth giant never touched wood, only water weed.',
  drinking: 'I stood still at Echo Step at night and heard water running inside the great tree far north.',
  ear: 'I heard the great tree drinking inside, so there was no leak and everyone took one bite.',
  below: 'I slapped the Last Stump over the Drop and counted to eight, and something below slapped back.',
};
/** The name of each part of the valley, big, once. */
export const ZONES: Readonly<Record<string, { name: string; line: string }>> = {
  longgrass: { name: 'Longgrass', line: 'Tall grass and wide sky. Easy to hide here.' },
  sogwood: { name: 'Sogwood', line: 'Wet ground and toadstools tall as houses.' },
  redleaf: { name: 'Redleaf', line: 'Red hills in big steps. Good for a leaf.' },
  olddam: { name: 'The Old Dam', line: 'A wall bigger than ours, with a hole in it.' },
  whitetooth: { name: 'Whitetooth', line: 'Slow going up. Fast coming down on your belly.' },
  windysteps: { name: 'Windy Steps', line: 'Stone pillars and wind that lifts a leaf.' },
  drop: { name: 'The Drop', line: 'Where the river runs off into cloud.' },
};
