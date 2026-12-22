# Earth and running water

The implementation is original arithmetic and shader code. No paper or Shadertoy source was copied.

- O'Brien and Hodgins, [Dynamic Simulation of Splashing Fluids (1995)](https://jamesobrien.com/papers/Obrien-DSS-1995-04/index.html): height fields coupled by virtual pipes.
- Mei, Decaudin and Hu, [Fast Hydraulic Erosion Simulation and Visualization on GPU (2007)](https://evasion.inrialpes.fr/Publications/2007/MDH07/index.html): four directional fluxes, pressure acceleration and a shared outgoing-volume limiter. Here this runs on the CPU, with a fixed 1/30 second step and Float64 arrays.
- Stava et al., [Interactive Terrain Modeling Using Hydraulic Erosion (2008)](https://cs.purdue.edu/cgvlab/www/publications/Stava08SCA/): interactive terrain and water as coupled height fields. This implementation does not erode the bed automatically.

The simulation uses 97 by 97 samples on every visual tier. Low tier updates the water mesh and wet-earth texture at 15 Hz; high tier uses 30 Hz. Both run the same 30 Hz arithmetic. A dry or balanced closed field sleeps. Springs and every drain or evaporation loss have separate cubic-metre counters. The lake is a sink, not an ocean simulated as thousands of full cells.

Land is the generated height plus signed centimetre differences. The optional `earth` object is version 1. Its fixed-length hexadecimal difference string is 37,636 ASCII bytes (empty until first dig); at most eight springs and 48 dams are allowed. Water depths and pipe velocities never enter a save. Old files have no `earth` and retain their original land and water.

`isle-earth` carries absolute cell differences (at most 256), with springs/dams only when changed. It is paced at the client and checked, owner-gated and recorded as a small fact by Room. Late arrivals receive the current packed land once. Undo retains 24 pointer strokes in the browser, and sends inverse patches through the same route.

The renderer uses a transparent depth-coloured skin, directional foam streaks, sky and lamp reflection, and a 90-second wet-earth stain. This is a shallow-water height-field approximation: no overhangs, underground tunnels or overturning waves.

The town sandbox is deferred: it needs an authoritative shared basin, a dawn-reset fact and arrival snapshots separate from owner-only island edits. It is not represented by a local-only toy.
