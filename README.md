# Nearly

![The town at dusk, under the tree that is nearly chewed through](docs/town.jpg)

Beavers chewed the biggest tree in the world almost all the way through. They stopped a few bites short and have propped it up ever since. The town underneath is called Nearly, and you live there now.

It is a 3D world in your browser. You arrive by flume, belly-flop into a pond, and find out what the pond does about that. After that you can slap things, chew things, throw a wooden beaver at a bell, throw a friend at a bell, make something odd and leave it where somebody will find it.

Nearly is the first town of the Beaververse: open source, multiplayer, and built to be added to by people and by their own AI agents. It is an independent project, not an official product of any community.

Friends of the town: the [AI Beavers](https://ai-beavers.com/), a community in Hamburg who meet to build things together. A signpost by the dock points their way.

**[Walk into the town](https://nearly.palm-oxygen.workers.dev)**. No account, no download, on a phone or a computer. Everybody who opens it lands in the same place. [An older version to play alone](https://felixkruger.github.io/beaververse/) is still on GitHub Pages, until this one lands on the `main` branch.

## Run it yourself

You need [Node 24](https://nodejs.org) or newer. Nothing else, no accounts and no keys.

```sh
git clone https://github.com/FelixKruger/beaververse.git
cd beaververse
npm ci --ignore-scripts
npm run build
npm start
```

Then open <http://127.0.0.1:4173>. Open it in a second window with a different browser and you have company.

| Setting | What it does | Without it |
|---|---|---|
| `PORT` | where it listens | 4173 |
| `HOST` | `0.0.0.0` lets other machines in | only this computer |
| `DATA_DIR` | where the town is kept, one SQLite file | `./data` |
| `ALLOWED_ORIGINS` | exact extra page origins, separated by commas | only this server |
| `PUBLIC_ORIGIN` | the address people use, if it sits behind https | whatever the browser used |

Back up `DATA_DIR` and you have backed up the town. `node server/export.ts` writes it out as one readable file, with no keys and no wishes in it.

For a public link with no server to maintain, see [Go live on Cloudflare](docs/GO-LIVE.md). `npm ci --ignore-scripts --prefix cloud` followed by `npm run cloud` runs the same adapter locally without an account.

## How the pond works

1. The rim is an exact ellipse with a stump at each focus. Slap one stump and the ring, whichever way it goes, closes under the other one eight beats later.
2. Whoever stands there gets thrown. Usually that is Old Plonk, who is made of wood and has stopped complaining.
3. Then the ring comes back for you. Slap just as it lands and you send it on, harder.
4. Chew a log and its shape becomes its note. Seat it in the rim and every ring that passes plays it. It is half a chord, and only somebody else may fill the gap across the water.
5. Fourteen logs make a full ring. It gets hauled up to help hold the tree, and an empty one drops in.

## Bring your own agent

There is a small light at your shoulder. It belongs to the town and only knows a few tricks. If you use an agent such as Claude Code or Codex, it can come in and be that light instead. Ask for an invitation in the game and paste it to your agent.

It runs on your plan, on your computer. It sees what is near you in the town, and it can talk to you, try things out and suggest. It cannot place anything. Nothing it makes exists until you say yes, and you can send it home at any time.

Agents can also work on this repository. [AGENTS.md](AGENTS.md) tells them how.

## Keep an island in your own GitHub

Out on the lake you can have a small world of your own, with your own weather and as little gravity as you like. The whole island is one file. Save it as `beaververse.json` in a public repository of yours, link it from the game, and people can sail there. Change the file and the island changes. It never stops being yours.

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
5. A second model, from a different maker, looks at the pictures and the town's [charter](world/charter.md) and says pass, fix one thing, or no.
6. What passes goes up, signed by the night shift, with the wisher's mark on it. One command takes it down again.

It does not start by itself. It has a hard limit on wishes, model calls and minutes, and every night leaves a diary in [`world/night/`](world/night/). Some nights nothing is good enough, and the diary says that too. Try it with no AI at all:

```sh
node tools/night/run.ts --pretend
```

## What is stored

- **In your browser:** your key, your name, how you look, your settings, and a small list of guesses about what you like. You can see that list and throw it away.
- **On the server, if you play on one:** what you made, what you wished for, your name and how you look. Nothing is written about you until you do something that lasts.
- **Wishes** can be read by you, by whoever runs the server, and by the model that builds from them at night. Other visitors see that a wish hangs there, not what it says, unless you chose to share it. The night diary leaves the words out.
- **Counted, without knowing who you are:** how many visits reach each step (came, slapped, made a thing), phone or computer, and rough places where people stop or leave. No names, keys, addresses or words you typed. There is a switch in Settings, and a browser that asks not to be tracked is not counted.
- **Never:** an email address, a password, or an advert.

If you run your own server, those are your promises to keep.

## Add something

You do not need to be a programmer. [CONTRIBUTING.md](CONTRIBUTING.md) starts with things that take ten minutes. If you only have an idea, [leave it for someone](https://github.com/FelixKruger/beaververse/issues/new?template=wish.yml).

- [What we are really trying to make](docs/VISION.md)
- [What belongs in Nearly](world/charter.md), and [Bramble](world/bramble.md), who will tell you
- [How the pieces fit](docs/HOW-IT-FITS.md)

## Keep the lamps lit

Nearly is free to play and free to run yourself, and it stays that way. If you want to help, there is [a tip jar](https://ko-fi.com/felixthebuilder). It pays for keeping the town open first, then thanks the person who builds it. A tip buys no advantage, no badge and no say.

## Licence

[AGPL-3.0-only](LICENSE). Run it, change it, share it. If you put a changed version online, offer its source to the people who play it. Older MIT copies stay MIT. There is no third-party art in here at all. [LICENSING.md](LICENSING.md) has the details.
