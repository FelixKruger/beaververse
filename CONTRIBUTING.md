# Leave something here

The town has gaps on purpose. This page is for people. If your agent is doing the typing, point it at [AGENTS.md](AGENTS.md) and come back when there is a picture.

## Ten minutes, no code

**Leave a wish.** [Say what is missing](https://github.com/FelixKruger/beaververse/issues/new?template=wish.yml). One sentence is plenty. Somebody else may build it, and make it their own.

**Link your island.** Made one in the game? Keep its file in your own GitHub and [tell us where it is](https://github.com/FelixKruger/beaververse/issues/new?template=island.yml).

**Tell us what felt wrong.** "I did not know I could slap" is worth more to us than a patch.

## An hour: make a thing

A thing is a short text file that says where some soft shapes go and what they do when a tail comes down. No 3D program, no code.

1. Copy one of the files in [`world/things/`](world/things/) and give it a new name.
2. Move the shapes about. Change what it does when somebody comes near.
3. Check it, and look at it:

   ```sh
   npm ci --ignore-scripts
   node tools/night/check.ts world/things/your-thing.json
   node tools/night/look.ts world/things/your-thing.json
   ```

4. Look at the dusk picture on your phone. Can a friend say what it is in five words?
5. Open a pull request with the file and the picture.

What we hope for is in [the charter](world/charter.md). It is one page. The short version: one clear idea, held up by something, with a small joke or a small kindness in it.

## A weekend: change the game

Start with [how the pieces fit](docs/HOW-IT-FITS.md). Then open an issue before anything big, so nobody spends a weekend on something that was never going to go in.

- `npm run check` and `npm test` pass.
- You looked at it on a phone, or at least on a phone-sized screen, and you say which.
- New words are plain, short, kind and true. A ten-year-old should know what to do after reading them once.
- No new dependencies and no downloaded or generated art. If you think we need one, say why first.
- One change per pull request.

## What happens then

A check runs by itself. If your pull request only adds things or islands and the check likes it, it gets a "data only" label, which mostly means it is quick to look at. A person looks at every pull request, and a person merges it. Nothing in this repository can merge code by itself.

You will get a yes, a "nearly, if you change this", or a no with a reason. If you think the no is wrong, say so. [Bramble](world/bramble.md) has been overruled before. She took it well.

If something of yours goes in and somebody else changes it later, your name stays on what you did.

## Please don't

- Send other people's art, characters, brands or music, even slightly changed.
- Put anything private in a file or an issue: addresses, keys, chat logs, photos of screens with names on.
- Send fifty things. Send the best one. A fleet of agents does not get a bigger say.

## Your rights, briefly

You keep your copyright. By sending it you offer it under [AGPL-3.0-only](LICENSE), like the rest, and you say that you may. See [LICENSING.md](LICENSING.md).

If you have found something that could hurt people, such as a way into the server, please don't put it in a public issue. Open a [private report](https://github.com/FelixKruger/beaververse/security/advisories/new) instead.
