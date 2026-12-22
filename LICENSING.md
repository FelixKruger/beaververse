# Who may do what with this

Copyright (c) 2026 Beaververse contributors.

## The short version

- The code, the words and the world data here are licensed under the GNU Affero General Public License, version 3 **only** (`AGPL-3.0-only`). The full text is in [LICENSE](LICENSE).
- You may run it, change it, share it and charge for it. If you run a changed version where other people can reach it, you have to offer those people your changed source, for free.
- Older copies that were MIT are still MIT.
- There is no third-party art in here. Every leaf, plank and beaver is made by code or data in this repository.

This page is a plain summary, not legal advice. Where it and [LICENSE](LICENSE) disagree, LICENSE wins.

## What the licence covers

Everything original in this repository: `src/`, `server/`, `shared/`, `tools/`, `bench/`, `tests/`, `world/`, `public/` and the documentation. No later version of the licence and no extra exception is granted.

When you send a pull request, you offer your contribution under the same licence, and you confirm you have the right to do that. You keep your copyright.

An island in your own repository is yours. Linking to it from here changes nothing about its licence. You decide what others may do with it, so it is kind to say so in a README next to it.

## Earlier MIT copies

The project was published under MIT up to and including commit `0bf56041ee19f96311a98197d40b95ef68ccb46f`. Nobody is taking that back. If you have a copy from then, or fetch one from the history, you can keep using it under MIT. The notice is kept in [LICENSES/Beaververse-MIT-through-0bf5604.txt](LICENSES/Beaververse-MIT-through-0bf5604.txt).

The commit after it, `476cc24`, moved the project to AGPL-3.0-only. Work from then on, including this town, is not offered under MIT. The history has not been rewritten.

## Art, sound and fonts

Earlier versions carried models by other people, each under its own licence. They are still in the history with their notices, and those licences still apply to them there. **None of those files are in this codebase.** Shapes are built by code, textures are computed when the game starts, and sounds are made in the browser.

If that ever changes, the file, its author, its source and its licence get listed here in the same pull request that adds it. We would rather it did not change.

## What we depend on

These are fetched by npm and keep their own licences. Nothing in this repository relicenses them.

| Package | Used for | Licence |
|---|---|---|
| three 0.187.0 | drawing, in the browser | MIT |
| ws 8.23.4 | live rooms, on the server | MIT |
| esbuild 0.28.2 | building | MIT |
| typescript 7.0.2 | checking types | Apache-2.0 |
| playwright-core 1.66.1 | taking test pictures | Apache-2.0 |
| @types/node, @types/three, @types/ws | checking types | MIT |

The built game contains three.js, so keep its notice when you pass a build on. This table is what the lock file declares. It is not a legal audit.

## If you run your own changed version

Section 13 of the licence asks for one thing people often miss: anyone who plays your changed version over a network must be offered its source, prominently and at no charge. A link in the game to **your** repository, at the version you are running, does it. A link to this one does not, unless you changed nothing.
