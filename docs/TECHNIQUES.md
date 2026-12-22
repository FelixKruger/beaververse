# Earth and running water

The implementation is original arithmetic and shader code. No paper or Shadertoy source was copied.

- O'Brien and Hodgins, [Dynamic Simulation of Splashing Fluids (1995)](https://jamesobrien.com/papers/Obrien-DSS-1995-04/index.html): height fields coupled by virtual pipes.
- Mei, Decaudin and Hu, [Fast Hydraulic Erosion Simulation and Visualization on GPU (2007)](https://evasion.inrialpes.fr/Publications/2007/MDH07/index.html): four directional fluxes, pressure acceleration and a shared outgoing-volume limiter. Here this runs on the CPU, with a fixed 1/30 second step and Float64 arrays.
- Stava et al., [Interactive Terrain Modeling Using Hydraulic Erosion (2008)](https://cs.purdue.edu/cgvlab/www/publications/Stava08SCA/): interactive terrain and water as coupled height fields. This implementation does not erode the bed automatically.

The simulation uses 97 by 97 samples on every visual tier. Low tier updates the water mesh and wet-earth texture at 15 Hz; high tier uses 30 Hz. Both run the same 30 Hz arithmetic. A dry or balanced closed field sleeps. Springs and every drain or evaporation loss have separate cubic-metre counters. The lake is a sink, not an ocean simulated as thousands of full cells.

Land is the generated height plus signed centimetre differences. The optional `earth` object is version 1. Its fixed-length hexadecimal difference string is 37,636 ASCII bytes (empty until first dig); at most eight springs and 48 dams are allowed. Water depths and pipe velocities never enter a save. Old files have no `earth` and retain their original land and water.

## Reading a stream

Give the water two scales. The 97 by 97 mesh carries volume, slope and velocity. A fine, moving normal breaks up the sky and stretches nearby lamp reflections across the pond. The light positions come from the same lamps as the rest of the scene. A second mirror pass per stream would spend most of its time drawing the island again. The trade is that reflections omit trees and characters. The distinction between surface shape and fine normals follows [Mark Finch, Effective Water Simulation from Physical Models](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models).

A wet triangle used to stop at a grid edge. Extend the level into the nearest dry sample, then intersect it with the finer terrain texture per fragment. Break the edge with world-space grain. Fade by both the actual water column and the interpolated depth. Using only the former turned nearly dry slopes into white lace. The bed shader bends the gravel coordinates under water, so the viewer sees moving stones even in clear shallows. Separate meshes seen through the water keep their shapes.

Run two samples of the town's brush texture along the current, half a cycle apart. Fade each out at its reset as in [Jasper Flick, Texture Distortion](https://catlikecoding.com/unity/tutorials/flow/texture-distortion/). Keep the standing riffles attached to the bed. On a fast drop, a separate instanced strip starts level and falls quadratically toward the next cell. Limit the number of strips and droplets per tier.

## Pulling the log

Probe both banks up to the span of the actual barrier. Chewed spars brace an earth core, with seepage on the drier side. The deeper side sets the direction and strength of the release. Prepare the wave mesh and its shaders when the dam goes in. Building them when it came out cost the phone its first frames.

The bar strains for 190 ms, then rolls through an arc as the supports sink. A curling surface and spray follow the initial kick and sampled current for about three seconds. Distort the foam in both directions. Straight brush strokes on a curling sheet looked like wood grain at eye height. The curl is a drawing over the height field. Only simulated water changes footing and carries floating objects. Each visitor sees the removal through the live earth patch and draws the burst from their local flow. Water history can differ after a late arrival.

The ground texture carries wetness, cut age, water depth and the exposed slope of an excavation. Mud dries over 72 seconds, prints fade in 32 and the wet stain lasts about 90. Steep cut faces stay bare. Sample the same mask at the root of each grass blade or flower so it disappears as a whole. For a new grassy hill, choose the clearer downhill side of the landing and make a shallow channel. Digging it as deeply as a requested river hid the stream below its bank.

## Keeping strokes

`isle-earth` carries up to 256 absolute cell differences and only the lists that changed. The room checks ownership and bounds, applies each patch immediately and sends it to people present. Late arrivals get the current packed land. Undo retains 24 pointer strokes and sends inverse patches through the same route.

The shared ledger combines the last value for each cell, including zero, and the latest spring and dam lists, including empty lists. Append once after three seconds of digging or 350 ms of quiet, and flush on departure, disconnect, replacement or shutdown. A durable patch can cover the full field. It has already been applied and must never be broadcast a second time. A pending rename also needs the updated bed or it can undo a dig on disconnect. Test replay with a fresh ledger, since two rooms using one store normally share their in-memory ledger.

The packed bed has a fixed size after the first dig. Only the first cut or a list change needs another whole-island size check. The browser sends small live patches and saves its full local copy separately on a three-second clock, on stopping and on page exit.

## Checking the result

Run `node tools/play.ts dam` and `node tools/play.ts dam --phone`. Compare the same release from above and from a friend's eye height. A closed bowl can fill without draining, so the test digs an outlet to the lake and checks the upstream and downstream volumes. The phone also shapes the bank while a second touch turns the camera.

For timing, close the second browser page, pin the phone to low across reload and start recording before pulling. Keep screenshot readbacks out of this release. The report separates animation-frame intervals from CPU time inside the stream tick. The latter excludes GPU rendering. The whole-field stress test is a separate workload from a player opening a dam.

A dam-only edit can skip decoding the terrain, copying the undo height field and rebuilding the shore. Low-tier frames can still miss a refresh when a simulation step and a mesh upload coincide. Prefer uploading on the intervening frame at 60 Hz. Bound the delay to a single simulation step in case the display is slower.

The town sandbox is deferred: it needs an authoritative shared basin, a dawn-reset fact and arrival snapshots separate from owner-only island edits. It is not represented by a local-only toy.
# Townsfolk

- Utility selection follows the score-and-inertia approach explained by David “Rez” Graham in [An Introduction to Utility Theory](https://www.gameaipro.com/GameAIPro/GameAIPro_Chapter09_An_Introduction_to_Utility_Theory.pdf). Needs choose a job; small prerequisite plans carry it out. No learned policy is involved.
- Paths use Hart, Nilsson and Raphael's A* (1968), sampled from the player's actual Walk data, with a binary heap and searches split over room steps. This is a navigation graph, not a picture of a route that ignores stairs.
- Fish and birds use Craig Reynolds' [Boids](https://www.red3d.com/cwr/boids/): separation, alignment and cohesion, plus a bounded fear force. Low tier reduces population, preserving the behaviour.
- Tansy uses retrieval before inference and a closed output vocabulary. The optional model chooses approved IDs; code owns facts, words, actions and the durable budget. See [FOLK.md](FOLK.md).
