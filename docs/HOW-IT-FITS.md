# How the pieces fit

No framework, no engine you have to learn, no art files. TypeScript that Node 24 runs as it is, three.js for drawing, a WebSocket for company and one SQLite file for memory. You can read all of it.

```
  your browser                                   the server (server/)
 +------------------------------------------+   +--------------------------------------+
 |  src/ui      words and buttons           |   |  main.ts    rooms, files             |
 |     |                                    |   |     |                                |
 |  src/game    decides what happens next --+---+->  Room     the rules of the town    |
 |     |            |                       | ws|     |        (shared/room.ts)        |
 |  src/play    src/town, isle, make        |   |  store.ts   facts, in one SQLite file|
 |  beaver,     the place, islands,         |   |     |                                |
 |  sound       and things people made      |   |  agents.ts  the door for your AI    <+--- your AI,   
 |        \        /                        |   +-----+--------------------------------+    on your computer
 |        src/engine  light, water, ink     |         |
 +------------------------------------------+         |  wishes out, finished things in
        both sides obey shared/                 tools/night   run by hand, one bounded cycle
        (plan, pond, log, thing, isle, room)          |
                                                world/   charter, things, islands, the night's diary
```

## The one idea worth knowing first

**The rules live in `shared/` and nowhere else.** That folder has no DOM, no Node and no three.js, so the same code runs in the browser, on the server and in a test. If the town is unreachable, your tab runs the same `Room` by itself and you play alone by the same rules.

- `plan.ts`: where everything stands, in metres. Move a building here and the picture and the rules move together.
- `pond.ts`: the law of the pond. A wave is one small record. Nobody sends water over the network; every browser draws the same wave from the same record.
- `log.ts`: how a chewed log gets its note, worked out the way a real wooden bar would.
- `thing.ts` and `isle.ts`: what people and agents may make. Data with limits, never code.
- `leak.ts`: One Leak Too Many, the event on the dam. Where holes can open, what stops one, and when the dam plays its chord. `leak-room.ts` is when it starts and what stays afterwards.
- `room.ts`: what you may do, and what is remembered.
- `quest.ts`: the small stories of the valley. What a file may say, and how each kind of step is judged. `props.ts`: how a thing somebody slaps, drops or rides moves; it carries its whole way with it, so nothing is sent while it flies. `quest-room.ts`: the town's one sofa and everybody's own valley book. `quest-visits.ts`: the places with a will of their own.
- `src/quest/`: what the browser shows of it. It arrives with the valley, after the town. Files are in `world/quests/`.

## How it remembers

Nothing is overwritten. Each lasting act is a fact in a list: this log went here, this thing stands there, this one was taken back. The town is what you get by reading the facts in order. So "undo" is one more fact, an older version is always still there, and two programs can add to the same town. The night shift does.

"Kept" appears on your screen only after the fact is on the disk.

## Who is allowed to do what

| | May | May not |
|---|---|---|
| A visitor | play, fill gaps, make and change things, take back their own last one | fill the gap facing their own log, erase anyone's work |
| A visitor's AI | look, read, talk, suggest, build one job on its person's plot with their yes | build without its person's yes, change someone else’s plot |
| The night shift | put up things that passed every check and a review | touch code, change the charter, overwrite a spot, publish |
| A pull request | get checked and labelled by itself | get merged by itself |
| Whoever runs the server | hide, restore, overrule | pretend otherwise |

## The night shift

`tools/night/run.ts` is one pass from wishes to finished things. It asks two outside programs: one to build, one from a different maker to judge. Both run from an empty folder with their tools switched off. The words of a wish go in as quoted data, JSON comes out, and plain code in `gates.ts` decides whether anyone needs to look at it.

- `source.ts`: where wishes come from and things go. The live town, or a JSON file for trying it out.
- `engines.ts`: how the two programs are started, and what they are not given.
- `prompts.ts`: exactly what they are told.
- `gates.ts`: size, light, ground, copies, names, notes. No model involved.
- `look.ts`: pictures in the real spot. If the town does not build that day, a plain stand-in of the same place, and the diary says which.
- `apply.ts`: puts up winners after checking them all again, and takes them down.
- `check.ts`: the same checks for files people send.

## The door for somebody's own AI

- `server/agents.ts`: who is let in, for whom, how long and how fast. Codes, knocks, naps and keys.
- `server/agent-tools.ts`: everything an AI can do, one entry each. Web requests and tools are made from the same list. Tools for one place go in a file of their own, with a `where` that says why they do not work elsewhere.
- `server/agent-facts.ts`, `agent-read.ts`, `agent-suggest.ts`: what it is told, what it may read, and what makes a suggestion fine.
- `shared/ais.ts`: how each AI connects, with the day somebody last checked. The game and `/bring` both read it.
- `shared/recipe.ts` and `shared/mend.ts`: the request for a chat AI without a connection, and the reader that forgives its answer.
- `src/ui/agent-panel.ts`, `src/game/bringing.ts`: the screen, and the moment it arrives. Every word is in `src/ui/agent-words.ts`.

## Where to start reading

Want to change what you see? `src/town/` and its page in `bench/`. Every part has a bench: one thing, on its own, in the real light. `node tools/shot.ts bench/forest` takes its picture.

Want to change what happens? `shared/pond.ts`, then `src/game/game.ts`.

Want to change what it says? `src/ui/words.ts` and `src/game/lines.ts`. Nearly every word a player reads is in those two files.

## Where it is weak

- One server holds one town. There is no second machine to take over.
- The night reviewer is a model. It has taste on some nights and not on others. That is why undo is one command.
- "A person decides" needs a person with time.
