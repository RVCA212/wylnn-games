# Crab Park

Freestyle skiing in a snow park, in 3D, played in landscape with two thumbs. There are no trick buttons: the skier is a simulated body
with muscles, weight and balance, and every trick is what the thumbs make it do.

This is [Crab Park](https://github.com/Max-lindberg/skispil) by **Max Lindberg and contributors**, a game for the browser, rebuilt for Wylnn.
The simulation, the park, the skier, the outfits, the camera, the words and the logo come from there. It is free software under the
**GNU GPL, version 3 or later** (see `LICENSE`), and so is this folder, unlike the other games of this repository. The drawing with
WebGPU is new and builds on Alpenglow, as do the pictures of snow and spruces (`assets/tex/snow.jpg`, `trees.jpg`).

## How it plays

| The player | The skier |
|---|---|
| Left thumb to a side | Turns. Up and down puts the weight on the tips or the tails: a butter. |
| Right thumb to a side, held | Winds up the shoulders. The ring shows the skier from above. |
| Right thumb flicked the other way at the lip | Throws: a spin. |
| Held down and flicked up, or the other way round | A frontflip, a backflip. Slanted: a cork. |
| A mitten, held in the air | That hand reaches for a ski. Where the right thumb is says for which grab, the left thumb tweaks it. |
| POP held and let go | Crouches and jumps. |
| Thumbs apart in the air | Left up and right down stretches the body, which turns slower. The other way round tucks it. |
| A tap after a fall | Starts again. |

## What is where

- `src/core`: the simulation, from `src/core` of the original, with its Danish names and notes. `physics.js` is new: Wylnn has no
  WebAssembly, so the library Jolt was replaced by a solver in plain JavaScript for just this body. It takes 240 steps a second, and 480 in
  moments that need it (`#delicate` in `sim.js`).
- `src/ride`: a ride without any drawing: `thumbs.ts` turns fingers into sticks, `run.ts` steps the simulation, `calls.ts` and `coach.ts` have the words.
- `src/render`: the picture. `look.ts` is the light that everything is made with, `stage.ts` puts it together, `camera.js` is the original's.
- `src/ui`: the menu and what is on the glass.
- `test/`: plays with scripted thumbs: a spin, both flips, a grab, a rail, a fall.
- `tools/`: makes everything in `assets`. Run a tool again when what it reads has changed:

| Tool | Makes | From |
|---|---|---|
| `bake-park.mjs` | `park.glb`, the light on the snow, the far mountains | `src/core/baner.js`, `tools/park/world.js` |
| `bake-pictures.mjs` | the skies, the prints, the icons | `tools/park` |
| `bake-rider.mjs` | `rider.glb` | `tools/rider` |
| `bake-poses.mjs` | `poses.glb`: how a hand gets to a ski, for each grab | `src/core/config.js`, `reach.js` |
| `bake-sounds.mjs` | the sounds | |

## What the original has and this does not

The snowboard, the map editor, replays and video, the simulated cloth, controllers and keyboards, and the sliders for body, skis and physics.
