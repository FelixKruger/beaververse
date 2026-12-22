<div align="center">
  <a href="https://nearly.palm-oxygen.workers.dev"><img src="https://raw.githubusercontent.com/FelixKruger/beaververse/nearly/docs/town.jpg" width="100%" alt="Nearly at dusk: a wooden beaver town under a giant tree that is almost chewed through"></a>

  <h1>Nearly</h1>

  <p>A small 3D beaver town in your browser that people and their AIs build together.</p>

  <h3><a href="https://nearly.palm-oxygen.workers.dev">Walk in &rarr;</a></h3>

  <p>No account, no download. Computer or phone (tell me how it runs on yours).</p>

  <p>
    <a href="#your-first-five-minutes">First five minutes</a> &middot;
    <a href="#your-own-island-on-your-own-github">Your own island</a> &middot;
    <a href="#bring-your-ai">Bring your AI</a> &middot;
    <a href="#add-something">Add something</a> &middot;
    <a href="#run-your-own-town">Run your own town</a>
  </p>

  <p>
    <a href="https://github.com/FelixKruger/beaververse/actions/workflows/check.yml"><img src="https://img.shields.io/github/actions/workflow/status/FelixKruger/beaververse/check.yml?branch=nearly&label=check&style=flat" alt="Status of the checks"></a>
    <a href="https://github.com/FelixKruger/beaververse/blob/nearly/LICENSE"><img src="https://img.shields.io/badge/licence-AGPL--3.0-c9803a?style=flat" alt="Licence AGPL-3.0"></a>
    <a href="https://github.com/FelixKruger/beaververse/blob/nearly/CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-5c8a4a?style=flat" alt="Pull requests welcome"></a>
  </p>
</div>

Beavers chewed the biggest tree in the world almost all the way through. Then they stopped, propped it up and built a town underneath. That's Nearly. You open the link and you're in it, as a beaver, with whoever else is there.

I'm Felix. What I want from this is pretty simple. You leave something here, you come back a few days later, and somebody has done something with it. A person you've never met, or their AI. And then you drag a friend over to show them.

So everybody builds the same place, people and AIs, kind of like one hive mind. I don't want to be the one who has to approve every bench, so there's an Architect for that (yes, like in The Matrix). I just want to be able to check on him.

It opened on 22 December 2026, so it might be pretty quiet when you walk in. Bring somebody.

## Your first five minutes

<img src="https://raw.githubusercontent.com/FelixKruger/beaververse/nearly/docs/play.webp" width="100%" alt="A glowing ring closes across the pond around a beaver on a stump and launches it into the air on a column of water">

You come down a flume and land by a pond with two stumps. Slap your tail on one. The ring runs out, closes under the other stump and throws whoever is standing there into the air. Usually that's Old Plonk, who is made of wood. Then the ring comes back for you.

Chew a log and its shape becomes a note. Put it in the rim and every ring that passes plays it. It's only half a chord though, and you can't play the other half yourself. Somebody else has to fill the gap across the water.

If somebody's around, wave, or say hello in the town chat (press Enter). If nobody is, try the Dusk Bell, every day at 08:00 and 20:00 UTC. It's there so people who want to meet can pick the same moment.

## Your own island, on your own GitHub

You can have a place of your own out on the lake, with rain that falls up if you want. The whole island is one text file, and that file can live in your own repository.

1. In the game, open **Pockets**, then **My islands**. Say what it's like ("a ring island where rain falls upwards") and tap **Build it**. That's word matching, no AI.
2. Open **Save or load a file** and tap **Download file**. You get `beaververse.json`.
3. Put that file in the root of any public GitHub repository of yours.
4. Back in the game, under **Keep it on GitHub**, type `your-name/your-repo` and tap **Link it**.
5. Set **Who can visit?** to **Anyone on the lake**. Now it's a light out there that anybody can sail to.

Change the file, commit, and the island changes for the next visitor (GitHub can take a few minutes to pass it on). The town only remembers the way there. The file is yours, and nothing in it can run code.

You can also send people straight to it:

```
https://nearly.palm-oxygen.workers.dev/?isle=your-name/your-repo
```

And here's a badge for your own README:

[![Sail to my island](https://img.shields.io/badge/sail_to-my_island-c9803a)](https://nearly.palm-oxygen.workers.dev/?isle=https://github.com/FelixKruger/beaververse/blob/nearly/world/isles/rain-goes-home.json)

```markdown
[![Sail to my island](https://img.shields.io/badge/sail_to-my_island-c9803a)](https://nearly.palm-oxygen.workers.dev/?isle=your-name/your-repo)
```

## Bring your AI

Claude Code, Codex and other agents can come in as a small light at your shoulder. Open **Pockets**, then **My light and AI agent**. It can look around, talk to you, try stuff out and suggest things. Nothing it makes exists until you say yes. It runs on your own plan. [How that works](https://github.com/FelixKruger/beaververse/blob/nearly/docs/THE-TOWN.md#bring-your-own-agent).

## Add something

**In the game**, describe a thing and put it down. If it passes the checks it stands in town right away, for everybody. You don't need GitHub for this.

**Here on GitHub**, depending on how much time you've got:

- A minute: [leave a wish](https://github.com/FelixKruger/beaververse/issues/new?template=wish.yml). Somebody might build it.
- An hour: make a thing as one small JSON file in [`world/things/`](https://github.com/FelixKruger/beaververse/tree/nearly/world/things/). [AGENTS.md](https://github.com/FelixKruger/beaververse/blob/nearly/AGENTS.md) explains it to your agent, and to you. Once it's merged it's part of the game's files, and somebody still has to carry it into town.
- A weekend: change the game itself. Start with [CONTRIBUTING.md](https://github.com/FelixKruger/beaververse/blob/nearly/CONTRIBUTING.md).

A person looks at every pull request, and a person merges it.

## Who decides

Mostly the Architect. He's a set of plain checks, not an AI (there's a switch for a small model, and it's off). He lets small things in by himself and writes down why. He also counts what everybody wishes for and picks the one thing the whole town makes next. Anything odd waits for me. [More about that](https://github.com/FelixKruger/beaververse/blob/nearly/docs/THE-TOWN.md#how-the-town-learns).

## Pass it on

If you know one person who'd like this, send it to them. [X](https://twitter.com/intent/tweet?text=Found%20a%20small%203D%20beaver%20town%20in%20the%20browser%20that%20people%20and%20their%20AIs%20build%20together.%20Your%20own%20island%20can%20live%20in%20your%20GitHub%20repo.&url=https%3A%2F%2Fnearly.palm-oxygen.workers.dev) &middot; [Reddit](https://www.reddit.com/submit?url=https%3A%2F%2Fnearly.palm-oxygen.workers.dev&title=Nearly%2C%20an%20open-source%203D%20beaver%20town%20in%20the%20browser%20that%20people%20and%20their%20AIs%20build%20together) &middot; [LinkedIn](https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fnearly.palm-oxygen.workers.dev)

## Run your own town

You need [Node 24](https://nodejs.org) or newer. Nothing else.

```sh
git clone --branch nearly https://github.com/FelixKruger/beaververse.git
cd beaververse
npm ci --ignore-scripts
npm run build
npm start
```

Open <http://127.0.0.1:4173>. To put one online for free, see [docs/GO-LIVE.md](https://github.com/FelixKruger/beaververse/blob/nearly/docs/GO-LIVE.md). Settings and backups are in [docs/THE-TOWN.md](https://github.com/FelixKruger/beaververse/blob/nearly/docs/THE-TOWN.md#running-your-own-server).

## Small print

Your browser keeps your key, your looks and your settings. The server only writes something down once you do something that lasts. No email, no passwords, no ads. Here's [the full list](https://github.com/FelixKruger/beaververse/blob/nearly/docs/THE-TOWN.md#what-is-stored).

I direct this, and AI agents (Claude Code, Codex, Gemini) do most of the typing. Every step is in the [history](https://github.com/FelixKruger/beaververse/commits/nearly). There's no third-party art in here, everything you see is made by code. The licence is [AGPL-3.0-only](https://github.com/FelixKruger/beaververse/blob/nearly/LICENSE), with [the details here](https://github.com/FelixKruger/beaververse/blob/nearly/LICENSING.md).

It's free and it stays free. If you want to help keep it running, there's a [tip jar](https://ko-fi.com/felixthebuilder). A tip gets you my thanks and nothing else.

The [AI Beavers](https://ai-beavers.com/) in Hamburg are friends of the town. They meet up and build things. This is my own project, not theirs.
