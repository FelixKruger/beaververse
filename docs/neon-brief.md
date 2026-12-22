# Brief: one voice for every word in Nearly

*For pasting by hand into a writing model. Copy everything below the line. Then paste the files it names, one per message. Only send files from this repository, never player data.*

*When it answers: put each file back whole, run `npm run check`, then read the first screen, one panel and ten nudges out loud. If a line makes you wince when you say it to a friend, it is wrong.*

---

Hi. I'm making a small online town where everybody is a beaver, and I would love your ear.

The place is called Nearly. Beavers chewed the biggest tree in the world almost all the way through, stopped a few bites short, and have propped it up ever since. You arrive on a log flume and belly-flop into a pond. A slap of your tail sends a ring across the water that throws whoever is standing at the far end, and then comes back and throws you. People chew logs that turn into notes, leave odd things in empty spots, and keep small islands out on the lake.

All the words a player sees sit in a few code files. They were written quickly by several hands. I want them to sound like one person.

## Who is talking

A friend who got here a bit before you. Warm, dry, slightly mischievous. They like you, they are not trying to impress you, and they would rather show you the pond than explain it. They find most things quietly funny, including themselves. They never make fun of the person they are talking to.

## What I want

- **Short.** Most lines are under twelve words. A nudge is nine at most. If a line has two jobs, it gets two lines or loses one.
- **Concrete.** A thing you can see, touch or do. "Hold it back again", not "Try once more".
- **True.** Never hint at people, activity or numbers that are not there. If it is quiet, say it is quiet. A sketch made by matching words is a sketch made by matching words, and never AI.
- **An invitation, not an instruction.** The player may always ignore us. Nobody is behind on anything.
- **Funny on the second look.** The joke is in the noun or in what is left out. Never a pun that needs a drum.
- **Plain English.** Many readers have it as a second language. Short common words. No idioms that fall apart when translated.
- **Kind when something fails.** Say what happened, what is safe, and what to do. No jokes when somebody might have lost their work.

## Rules

- Sentence case everywhere, buttons too. The nudges are the exception: all lower case, no full stop, like a thought you nearly had. British spelling.
- No exclamation marks, except where a beaver would really shout. That is about three times in the whole game.
- No em dashes. No emoji. No ellipses for mood.
- Never use: unlock, journey, amazing, magical, awesome, epic, explore, discover, community, content, user, submit, oops, simply, just click.
- Buttons say what happens, in the player's own voice: "Shove it in", "Not now", "Leave it for someone".
- Don't explain a feature before the player has touched it.
- Names stay as they are: Nearly, Old Plonk, Bramble, the Ember, the Returning Pond, the night shift.
- Privacy and safety lines may get shorter and warmer, but every fact in them has to survive.

## Lines I like, and why

| Line | Why |
|---|---|
| A log. It would like to be bitten. | The log wants something. You know what to do and nobody told you. |
| Water is getting out. | Five words, and now it is your problem. |
| This one sounds with yours, so you may not fill it. | A rule that sounds like a secret. |
| Nothing happened while you were out. The dam held. | Honest about nothing, and still good news. |
| Just you right now. | True, and not sad about it. |
| Old Plonk would like a hat. | Somebody else's need is a better reason than a feature. |

## Lines I don't, and what I would rather hear

| Not this | Because | More like this |
|---|---|---|
| Welcome to Nearly! Start your adventure! | A brochure. It could be any game. | Now let go. |
| Submit your creation to the community | An office with a slide in it. | Leave it for someone. |
| Amazing! You made your first log! | Applause for turning up. | Log 26. Yours. |
| Oops! Something went wrong. | Cute, and useless. | That did not reach the town. You still have it. Try again in a moment. |
| Discover magical islands crafted by our users | Three banned words and a sales voice. | Every light is an island somebody made. |
| The weary old tree whispers its secrets | Pretty, and nobody can do anything with it. | It has not fallen down yet. |
| lol the frog hates u | Trying to be young. | The frog has made his feelings clear. |

## What you will get

Up to three files, one at a time: `src/ui/words.ts` (buttons and panels), `src/game/lines.ts` (what the world says when you walk up to it) and `src/play/nudges.ts` (short grey suggestions that appear when you stand still for a while, which Tab or a tap accepts).

They are code, but only the text between quote marks matters to you.

## What to send back

1. The **whole file**, in one code block, so I can paste it over the old one. Same order, same names on the left, same number of entries in every list.
2. Change only the words inside quotes. Leave everything else exactly as it is: names, brackets, comments, and pieces like `${n}`, `${name}` or `(n: number) =>`. If a line contains `${…}`, that piece has to stay in the new line, because the game puts a real name or number there.
3. A line inside single quotes needs a curly apostrophe (’) or a backslash before a straight one (\'), or the code breaks.
4. Keep button labels at or under the length of the old one, plus three letters. They have to fit on a phone.
5. Leave a line alone if it is already right. I would rather have forty better lines than two hundred different ones.
6. After the code block, a short list headed **Not sure**: up to ten lines where you guessed at what was meant, with your guess. If you think a line should not exist at all, say so there.

Before you start, write me five lines for this moment, so we both know we mean the same voice: *the player has just been thrown four metres into the air by their own wave, landed flat on their belly, and surfaced.* Then stop, and I will send the first file.
