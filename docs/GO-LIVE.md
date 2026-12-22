# Put Nearly online

One address for everything: the page, the live town, the islands and the door for agents. It runs on Cloudflare, so there is no server to look after. The town's whole memory lives in one place there, and the same rules run it as on your own computer.

## The short way

You need [Node 24](https://nodejs.org) or newer and a free [Cloudflare account](https://dash.cloudflare.com/sign-up).

1. **Get it ready.** In the project folder:
   ```sh
   npm ci --ignore-scripts
   node node_modules/esbuild/install.js
   npm ci --ignore-scripts --prefix cloud
   node cloud/node_modules/esbuild/install.js
   ```
2. **Try it here first.** `npm run cloud`, then open <http://127.0.0.1:8791>. This is the real thing on your own computer, and it needs no account. Ctrl+C stops it.
3. **Sign in.** `npm run cloud:login`. A browser page opens and asks you to allow it.
4. **Go.** `npm run cloud:deploy`. The last line is your public address, something like `https://nearly.your-name.workers.dev`. Open it on your phone and on your computer: you should meet yourself in town.
5. **Take the owner's key.** Make a password of at least 24 letters and keep it in your password manager. Type `npm run cloud:owner-key` and paste it when asked. With it you can hide things and turn back time. Nobody can do either without it.

Running step 4 again publishes a newer version. Everybody drops out for a few seconds and comes back as the same beaver, in the same place.

## If something bad appears

Set the key for this window, then use it. In PowerShell:

```powershell
$env:NEARLY_OWNER_KEY = 'your password'
node cloud/owner.ts https://YOUR-TOWN list
node cloud/owner.ts https://YOUR-TOWN hide PIECE-ID
```

`hide` takes a thing away for everyone within two seconds. `ok` puts it back. `back` returns to the version before.

**Turn back the whole town:** `node cloud/owner.ts https://YOUR-TOWN restore 2026-12-21T12:00:00Z`, with the moment you want, up to 29 days ago. Everything newer is gone from the town. Keep the "undo" line it prints: that is the way forward again. This part can only be tried on the real thing, never at home.

**Take it offline:** in the Cloudflare dashboard, open Workers, choose *nearly*, then Settings, and switch off its `workers.dev` address. The memory stays. Deleting the Worker's storage erases the town for good.

## What it costs

Nothing, while it is small. Cloudflare's free plan stops when it runs out for the day. It does not send a bill.

| | One player who never stands still | The free plan, each day |
|---|---|---|
| Messages, counted 20 to 1 | about 2,300 an hour | 100,000 |
| Time awake, shared by everyone | 461 units an hour for the whole town | 13,000 |
| Things written down | nothing for playing, 1 or 2 for each thing kept | 100,000 |

So: the town can be awake all day, with roughly 40 hours of constant running about between everybody. Standing and talking costs almost nothing. After that it is a small paid plan. [Where these numbers come from](CLOUDFLARE.md).

## Let everybody see what happens

In your GitHub repository, under Settings, then Secrets and variables, then Actions:

- Add a **variable** called `TOWN_ADDRESS` with your https address. From then on, once a day, the town writes its diary: a pull request with everything new, who made it, and the whole public town as one readable file. A person looks and merges. It holds no keys, no wishes, and nothing from private islands or friends' rooms. The page on GitHub Pages will join the live town too, once you also add its address to `ALLOWED_ORIGINS` in `cloud/wrangler.jsonc`.
- Under Settings, Actions, General, allow Actions to create pull requests.
- To publish with a button instead of a terminal, add two **secrets**: `CLOUDFLARE_API_TOKEN` (Cloudflare's "Edit Workers" template) and `CLOUDFLARE_ACCOUNT_ID`. Then use Actions, deploy, Run workflow. Nothing is ever published by itself.
