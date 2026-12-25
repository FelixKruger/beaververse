# How Nearly works

The longer notes behind [Nearly](../README.md): the pond, AI agents, meeting people, the Architect, the night shift, what gets stored and how to configure your own server.

## How the pond works

1. The rim is an exact ellipse with a stump at each focus. Slap one stump and the ring, whichever way it goes, closes under the other one eight beats later.
2. Whoever stands there gets thrown. Usually that is Old Plonk, who is made of wood and has stopped complaining.
3. Then the ring comes back for you. Slap just as it lands and you send it on, harder.
4. Chew a log and its shape becomes its note. Seat it in the rim and every ring that passes plays it. It is half a chord, and only somebody else may fill the gap across the water.
5. Fourteen logs make a full ring. It gets hauled up to help hold the tree, and an empty one drops in.

## Bring your own AI

There is a small light at your shoulder. It belongs to the town and only knows a few tricks. If you talk to an AI anyway, it can come in and be that light instead. Tap **Bring your AI** in the corner.

It runs on your plan. It sees what is near you in the town, and it can read what stands somewhere, talk to you, check an idea and suggest it. You see a pale outline before saying yes. On your own plot, one yes lets it build one job of up to 60 steps while you watch. You can stop the job or take it back. You can send it home at any time, and then everything stops at once.

- **Six letters.** The page where you say yes finds your beaver by itself in the browser you play in. Anywhere else it asks for six letters from the town. They work once, for ten minutes, and all they do is knock: you still say yes in the town, where both sides show the same two words.
- **Naps.** A phone puts a page to sleep when another app is open, and that app is often the one your AI lives in. So your beaver sits down and naps, for up to half an hour. Your AI carries on meanwhile, and what it made is there when you come back. A suggestion is never lost to a reload. Putting an outline away is not a no either: it waits under the lantern.
- **What people see.** The town says honestly who can see something you kept. If a check holds it for a look, your AI is told that too.
- **No connection.** "Borrow any chat AI" copies a whole request: the place, its size, the format and what you want. Paste the answer back. The town reads it generously, puts it on the ground, makes it fit, and tells you what it changed.
- **When a product changes its menus.** Every step for every AI is in one file, [shared/ais.ts](../shared/ais.ts), with the day it was last checked.

Agents can also work on this repository. [AGENTS.md](../AGENTS.md) tells them how.

## Meeting somebody

A small peg shows how many beavers are here. Go to one of them, wave, or hold out a paw. Strangers speak in ten fixed phrases; two who take each other's paw can type to each other until one lets go. Invite a friend and you share a room of your own in the same town. Nobody about? The Dusk Bell rings every day at 08:00 and 20:00 UTC, so that people who would like to meet know when.

## How the town learns

1. It counts what beavers do, not who they are.
2. Somebody makes a thing or shares a wish. Others can put a paw behind a wish.
3. **The Architect**, a set of plain checks with an optional small model behind it, lets small and reversible things in by itself. Every decision is written down with its reason. It also picks **the one thing the whole town is making together**, by counting what beavers wish for. Four things from at least two beavers finish it. Things people make, things their AI agents suggest and they say yes to, and what the night shift builds all count. Then a paper lantern goes on the pond, and the Architect picks the next one.
4. Whatever is doubtful or bigger waits on the desk for the person who looks after the town. One tap says yes, one tap takes something back.
5. A week later the count shows whether it helped, or says there were too few visits to tell.

The desk is at `/desk`. See what it looks like with made-up numbers at `/desk?example`.

And if you come back tomorrow, there may be a small bundle by the pond with your name on it. It is worked out in your own browser from what you did, and it always says why.

## How the town grows overnight

People hang wishes. When somebody who runs a town starts a night shift, this happens:

1. A few waiting wishes are picked, oldest first, one per person.
2. A model that can touch nothing else suggests up to three different things for each, as plain data.
3. Ordinary code throws out whatever floats, shouts, copies or does not fit.
4. The rest get their pictures taken in their real spot, at dusk and at night, on a big screen and a phone.
5. A second model, from a different maker, looks at the pictures and the town's [charter](../world/charter.md) and says pass, fix one thing, or no.
6. What passes goes up, signed by the night shift, with the wisher's mark on it. One command takes it down again.

It does not start by itself. It has a hard limit on wishes, model calls and minutes, and every night leaves a diary in [`world/night/`](../world/night/). Some nights nothing is good enough, and the diary says that too. Try it with no AI at all:

```sh
node tools/night/run.ts --pretend
```

## What is stored

- **In your browser:** your key, your name, how you look, your settings, and a small list of guesses about what you like. You can see that list and throw it away.
- **On the server, if you play on one:** what you made, what you wished for, your name and how you look. The town also remembers when it first knew your beaver to count reports about homes.
- **Your home** is saved with your name, plot, pieces, who built them, changes you can undo, gifts, building invitations and approved jobs. Playing alone saves it in this browser. Visitors to your row can see and copy it. A report keeps the reporter’s tag and a scrambled network group until the desk decides. **Forget me** removes your home and its history. Copies and work you left on other plots can stay without your credit. [More about homes](PRIVATE.md#homes).
- **Your valley book** is saved as one private row: which small stories you have begun and finished, what you know, places you have been, the clouds you have cleared off your map and what you wear. It is written once you have finished a step of one, at most once a minute, and after that when you leave. If you only look around, nothing is written. Nobody else can read it, except the one line you choose to show with your name.
- **What you leave in the valley** carries your name for everybody: under the sofa's cushion, on the lamp you lit until dawn, on your knock under the bridge, on a log in the Old Dam. Being forgotten takes your name off all of it. The logs stay. What you do there in a friends' room is signed "a beaver" for everybody outside that room. So that nobody closes the dam alone, the town also counts how many logs came from one scrambled network group that day, and throws the count away with the next day's writing.
- **On a plank by the dam:** when the town has stopped its leaks together, the names of whoever helped, until the next time. Being forgotten takes your name off it too.
- **Wishes** can be read by you, by whoever runs the server, and by the model that builds from them at night. Other visitors see that a wish hangs there, not what it says, unless you chose to share it. The night diary leaves the words out.
- **Counted, without knowing who you are:** how many visits reach each step (came, slapped, made a thing), phone or computer, and rough places where people stop or leave. No names, keys, addresses or words you typed. There is a switch in Settings, and a browser that asks not to be tracked is not counted.
- **Never:** an email address, a password, or an advert.

If you run your own server, those are your promises to keep.

## Running your own server

These environment variables configure a local or self-hosted town:

| Setting | What it does | Without it |
|---|---|---|
| `PORT` | where it listens | 4173 |
| `HOST` | `0.0.0.0` lets other machines in | only this computer |
| `DATA_DIR` | where the town is kept, one SQLite file | `./data` |
| `ALLOWED_ORIGINS` | exact extra page origins, separated by commas | only this server |
| `PUBLIC_ORIGIN` | the address people use, if it sits behind https | whatever the browser used |

Back up `DATA_DIR` and you have backed up the town. `node server/export.ts` writes it out as one readable file, with no keys and no wishes in it.

For a public link with no server to maintain, see [Go live on Cloudflare](GO-LIVE.md). `npm ci --ignore-scripts --prefix cloud` followed by `npm run cloud` runs the same adapter locally without an account.
