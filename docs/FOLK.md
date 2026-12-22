# The town's small inhabitants

Wick is a lantern vole. Peg is a hedgehog with one carrying log. Muddle is a mole with a broom and two games. Pip and Pip too follow, fish and nap. Tansy is a snail with a teapot shell. None counts as a visitor. Bramble's words are unchanged.

`shared/folk.ts` scores jobs from fatigue, dusk, nearby people, held objects, fear and failed routes. Carrying has a prerequisite: go to the timber, pick up one prop, take it to the pile, put it down. These are scenery logs; they never fill a person's musical gap or claim somebody built anything. A blocked plan yields, searches around the crowd, then changes jobs. The seeded choices and 100 ms steps run in `Room`, including the tab's offline room. Empty rooms do not advance. Restarting starts the folk afresh; walking creates no town facts.

## Feet and eyes

The player's `Walk` lives in `shared/walk.ts`, re-exported at its old browser path. `tools/bake-folk.ts` runs the real high-tier town headlessly and records that Walk's decks and solids. `tools/bake-folk-graph.ts` samples the ground and every deck, checks both directions of each edge against the real step heights, rejects submerged ground, and writes the numeric graph. Regenerate both when town collisions change. A test connects every pair of named places, including the bridge, dam stair and crest.

A* uses a heap and an admissible Euclidean distance. Room searches yield every 48 expansions. Straight, level route runs are smoothed; bends and height changes stay. People and folk have local personal space; placed things block their spots. Sight samples the actual solid shapes and terrain. Hiding cannot be found before the count or through an obstacle, and its ordinary name tag does not reveal it through a wall. Cosmetic surfaces without a Walk collider cannot block these eyes.

The browser interpolates the room's snapshots and poses the procedural bodies. Boids are local decoration: 32 fish and 16 birds, or 16 fish and 8 birds on low. The same separation, alignment, cohesion and splash fear run on both tiers. Nobody sends individual fish over the wire.

## Tansy's optional brain

The default is `none`. The game and both of Muddle's games work without inference. Only the questioner's browser receives a full answer; others can see that Tansy is chatting. A model answer carries `AI` over Tansy's head. Written replies do not. Preferences are kept only in the room's visit memory and discarded on leave. Notebook contents, network addresses, player keys and identities are never attached to a prompt. Unchosen maker names are replaced with “a town builder.”

Tansy speaks for herself. The model gets who she is, eight true lines about the town (`book` in `shared/folk-words.ts`), what is true right now (the time of day, how many logs, how many beavers, what stands beside you), and the last two things you said to each other this visit. It answers with one or two sentences and, if you asked for it, one action: lead you to the fire, the bridge, the quiet bank or the dam stair, or keep a quiet minute that the room checks.

Before anybody hears a sentence, code reads it (`guardedAnswer` in `shared/folk-talk.ts`). It must be short, kind, without links, contacts, markup or talk of keys and accounts. It may not claim to be a person, say who came or went, or contain a number she was not told. If it fails, you get the written answer and no `AI` tag. She can still be wrong about the world beyond town, and the sheet says so. What the town knows exactly (how many logs, who made this, what you asked her to remember) is answered from the facts and not by the model. Neither is somebody who writes that they are hurting.

A question is at most 160 letters, the whole request at most 4,096 bytes and an answer at most 120 tokens. Questions have a three-second pace, the model an eight-second one, and after 2.5 seconds the written answer is used. The owner can call `TalkService.off()` or restart with the provider set to none. Choose a small model that answers directly: one that thinks aloud first uses up its tokens and falls back every time. `node tools/folk-model.ts qwen2.5` holds a real conversation with a model already installed here and prints what she said, what she tried to say and how long it took.

The global UTC-day reservation is stored synchronously in the existing private SQLite rows **before** inference. The default is 100 calls/day for the whole town across all rooms, including failures and timeouts. No durable store, exhausted cap, provider error or invalid output means the written answer. The reservation survives Node and Durable Object restarts. This cap does not promise that other applications sharing the provider account have used no allowance.

### Owner settings

Node reads `FOLK_BRAIN=none|openai` (none by default), `FOLK_MODEL_URL` (the base including `/v1`), `FOLK_MODEL`, optional `FOLK_MODEL_KEY`, and `FOLK_DAILY`. An owner may point it at Ollama or LM Studio. No browser calls the provider. A setting containing credentials in its URL is rejected. The browser's standalone room always uses written answers.

Cloudflare reads `FOLK_BRAIN=cloudflare` and `FOLK_DAILY` and uses an optional binding named `AI`. Add the Workers AI binding in the owner's Wrangler configuration only when intentionally enabling it. The model ID is `@cf/ibm-granite/granite-4.0-h-micro`; no API token is sent to the page. This change does not enable a binding, deploy anything or make a paid call.

### Cost, checked 22 December 2026

[Cloudflare's model page](https://developers.cloudflare.com/workers-ai/models/granite-4.0-h-micro/) lists **USD 0.017 per million input tokens** and **USD 0.112 per million output tokens**. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) gives **10,000 free Neurons/day**, resetting at 00:00 UTC. Free-plan operations fail after the allowance; paid accounts are charged **USD 0.011/1,000 Neurons** beyond it. A provider failure becomes a written answer here.

For 100 questions at an assumed 750 input and the maximum 120 output tokens each:

`100 × (750 × 0.017 + 120 × 0.112) / 1,000,000 = USD 0.002619`.

Those are model inference amounts before any shared free allocation; Workers and Durable Object hosting are separate. They are not a promise about local electricity or hardware costs. No Cloudflare inference was used to develop this feature.

## Repeatable checks

`npm run check`, `npm test`, `node tools/play.ts folk`, and `node tools/play.ts folk --phone --low` exercise the town. The folk scene uses a disposable loopback fixture, a controlled clock and a deliberately small stand-in model. It advances more than three minutes of rules, ends a game, changes the model to none and compares two browsers. It is accelerated game time, not a three-minute human playtest. The production server has none of the fixture's clock routes.

`node tools/folk-model.ts` uses one specific already-installed local Ollama model, makes ten synthetic exchanges and writes the actual outputs to ignored artifacts. It never downloads a model. `node tools/folk-loading.ts --base=HEAD~3` compares a chosen committed baseline and the working tree without modifying either. Its raw five-run distributions matter more than a single delta. Browser phone emulation does not establish performance on a physical phone.

The current scope does not include hat theft, repairing leaks or a general-purpose GOAP action library. Jobs and games are intentionally small. A denser town may need a spatially indexed sight map and additional hiding candidates.
