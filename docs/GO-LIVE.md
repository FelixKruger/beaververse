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
5. **Take the owner's key.** Make a password of at least 24 letters and keep it in your password manager. Type `npm run cloud:owner-key` and paste it when asked. Then open your address with `/desk` at the end, on your phone, and paste the key once. That is your desk: what people do, what they want, what the Architect let in without you, and one card at a time that waits for your yes. With the key you can also hide things and turn back time. Nobody can do any of it without it.

Running step 4 again publishes a newer version. Everybody drops out for a few seconds and comes back as the same beaver, in the same place.

## If something bad appears

On the desk, one tap takes a thing back, hides a beaver from the public town for a day, or closes the doors to strangers. From a terminal you can do the same and more. Set the key for this window, then use it. In PowerShell:

```powershell
$env:NEARLY_OWNER_KEY = 'your password'
node cloud/owner.ts https://YOUR-TOWN list
node cloud/owner.ts https://YOUR-TOWN hide PIECE-ID
```

`hide` takes a thing away for everyone within two seconds, and whatever stood there before is seen again. `ok` puts it back. `back` with the number of an older version brings that one to the front. When two different beavers report the same thing it hides by itself until you have looked.

**Turn back the whole town:** `node cloud/owner.ts https://YOUR-TOWN restore 2026-12-21T12:00:00Z`, with the moment you want, up to 29 days ago. Everything newer is gone from the town. Keep the "undo" line it prints: that is the way forward again. This part can only be tried on the real thing, never at home.

**Take it offline:** in the Cloudflare dashboard, open Workers, choose *nearly*, then Settings, and switch off its `workers.dev` address. The memory stays. Deleting the Worker's storage erases the town for good.

## What it costs

Nothing, while it is small. Cloudflare's free plan stops when it runs out for the day. It does not send a bill.

| | One player who never stands still | The free plan, each day |
|---|---|---|
| Messages, counted 20 to 1 | about 2,300 an hour | 100,000 |
| Time awake, shared by everyone | 461 units an hour for the whole town | 13,000 |
| Rows written down | nothing for playing, about 3 for each thing kept, about 20 a minute while somebody digs | 100,000 |

So: the town can be awake all day, with roughly 40 hours of constant running about between everybody. Standing and talking costs almost nothing. The town stops writing new things down for the day well before the plan would. After that it is a small paid plan. [Where these numbers come from](CLOUDFLARE.md).

**What it cannot promise.** The free plan has a fixed day. The town limits what one beaver, one household and everybody together may send and keep, and shuts out an address that floods it. Somebody with many addresses and bad manners could still use the day up. Then the town is closed until midnight UTC, nothing is lost and nobody gets a bill.

## Let everybody see what happens

In your GitHub repository, under Settings, then Secrets and variables, then Actions:

- Add a **variable** called `TOWN_ADDRESS` with your https address. From then on, once a day, the town writes its diary: a pull request with everything new, who made it, and the whole public town as one readable file. A person looks and merges. It holds no keys, no wishes, and nothing from private islands or friends' rooms. The page on GitHub Pages will join the live town too, once you also add its address to `ALLOWED_ORIGINS` in `cloud/wrangler.jsonc`.
- Under Settings, Actions, General, allow Actions to create pull requests.
- To publish with a button instead of a terminal, add two **secrets**: `CLOUDFLARE_API_TOKEN` (Cloudflare's "Edit Workers" template) and `CLOUDFLARE_ACCOUNT_ID`. Then use Actions, deploy, Run workflow. Nothing is ever published by itself.
