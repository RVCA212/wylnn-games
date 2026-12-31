# AlpenSki

Freestyle skiing in a snow park, in 3D, played in portrait with two thumbs: a dial and one button, as in Alpenglow.

This is based on [skispil](https://github.com/Max-lindberg/skispil) by **Max Lindberg and contributors**, a game for the browser. The park,
the skier, the outfits, the grabs and the body that falls come from there. It is free software under the **GNU GPL, version 3 or
later** (see `LICENSE`), and so is this folder, unlike the other games of this repository. The mark, the colors of the panels, the rules of
the ride, the camera, the panels, their icons and some of the sounds come from Alpenglow, as do the pictures of snow and spruces
(`assets/tex/snow.jpg`, `trees.jpg`). The drawing with WebGPU builds on it too.

## How it plays

| The player | The skier |
|---|---|
| Slides the dial | Carves to that side. The dial comes to wherever the left thumb is. |
| Holds the button on the snow | A tuck: faster. Letting go is a small jump, higher the longer it was held: the ring round the button shows it. |
| Holds the button in the air | A hand on the ski: a Safety. |
| Holds it and slides down or up | A backflip or a front flip, until the button is let go. |
| Holds it and slides to a side | Another grab: Mute or Tail, Critical or Nose in a front flip, Japan or Stale in a backflip. |
| Slides the dial in the air | A spin. Together with a flip: a cork, or forwards a misty. |
| Rides at a rail | Gets on by themself. The dial turns the skis across, the button jumps off. |

- **Five parts**: Rails, The Drop, The Wall, Tubes and Big Air. A trick on a part fills its diamond. Two good things in a row give half as much
  again, up to three times the points. A shaky landing or a fall begins the row anew.
- **Three rides**: morning, sunset and night. The later ones help less and forgive less (`RULES` in `rider.ts`). Each has three goals (`goals.ts`).
- **The Drop** is an edge of the hill: one flies far off it only with the button held.
- **A rail counts after the landing**, together with the flight off it.
- **The body goes first**: it tips over onto the edges, and the way bends as far as it leans (`carve` in `rider.ts`). For a jump the legs
  push for 0.13 seconds before the skis leave the snow. The snow presses back in hollows, in turns and at a landing, and the legs are a
  spring that gives way (`body.ts`).

## What is where

- `src/core`: the simulation, from `src/core` of the original, with its Danish names and notes. The game uses its park (`terrain.js`), its
  poses (`pose.js`, `reach.js`), and all of it for a fall. `physics.js` is new: Wylnn has no WebAssembly, so the library Jolt was replaced by
  a solver in plain JavaScript for just this body.
- `src/sim`: the rules, without any drawing: the park (`ground.ts`), the ride, the flights and the rails (`rider.ts`), names and points
  (`tricks.ts`), the body (`pose.ts`, `body.ts`), a fall (`tumble.ts`), the camera and the tips (`coach.ts`). `session.ts` puts one way down
  together, `show.ts` all that is on screen.
- `src/render`: the picture. `look.ts` is the light that everything is made with, `stage.ts` puts it together, `overlay.ts` has the controls.
- `src/ui`: the panels over the picture. `pads.ts` turns fingers into the dial and the button.
- `test/`: plays with scripted and with random thumbs.
- `tools/`: makes what is in `assets`. The icons and sounds that are not named in these tools are copies from Alpenglow, whose tools make them.
  Run a tool again when what it reads has changed:

| Tool | Makes | From |
|---|---|---|
| `bake-park.mjs` | `park.glb`, the light on the snow, the far mountains | `src/core/baner.js`, `tools/park/world.js` |
| `bake-pictures.mjs` | the skies, the prints, the icons | `tools/park` |
| `bake-rider.mjs` | `rider.glb` | `tools/rider` |
| `bake-poses.mjs` | `poses.glb`: how a hand gets to a ski, for each grab | `src/core/config.js`, `reach.js` |
| `bake-sounds.mjs` | the sounds | |

## What the original has and this does not

Steering by balance and wind-up, butters, the choice of a start and of a camera, the snowboard, the map editor, replays and video, the
simulated cloth, controllers and keyboards, and the sliders for body, skis and physics.
