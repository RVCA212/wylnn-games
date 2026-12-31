# Fall Line

Downhill skiing against the clock. One wild slope with three ways down, one skier, and your own best ride beside you as a ghost. In 3D, played in
portrait with two thumbs. Built with three.js on WebGPU.

- `src/world`: the slope. `runs.ts` has its plan: the three runs, how steep they are, ramps, cliffs, trees and medals. `ground.ts` is the snow as
  the rules see it, `place.ts` the file that the slope comes in, `massif.ts` the mountain it lies on, `light.ts` the sun and the colors of the morning.
- `src/sim`: the rules, without any drawing: the ride (`racer.ts`), one way down with its clock and landings (`session.ts`), the tape that the
  ghost and the replay come from (`tape.ts`), where time was won and lost (`compare.ts`), medals and own times (`profile.ts`),
  how the racer holds themself and falls (`body.ts`, `fall.ts`), the cameras (`camera.ts`, `views.ts`, `replay.ts`). `show.ts` puts all
  that is on screen together, from the title to the results.
- `src/render`: the 3D picture. `stage.ts` puts it together. `look.ts` is the light for every material, `snow.ts` the piste, `cliffs.ts` the rock,
  `racer.ts` the racer and the ghost, `massif.ts` the whole mountain, `line.ts` the ridden line on it, `vista.ts` the mountains far away, `ring.ts` the
  ring that says when to land, `dash.ts` the clock, the speed and the controls.
- `src/ui`: the panels over the picture. `pads.ts` turns fingers into steering, braking and jumping.
- `test/`: plays the rules with scripted and with random thumbs, and checks the slope and what is drawn.
- `tools/`: makes everything in `assets`, see below.

## How it plays

| The player | The racer |
|---|---|
| Taps anywhere | Pushes out of the start, and the clock runs. |
| Pushes the stick to the left or to the right | Carves to that side: the farther, the harder. The stick stays in its place, but the thumb can come down anywhere on that half. |
| Holds the stick in the middle or straight up, or lets go of it | Goes straight on and sits low: a tuck, and the fastest there is. |
| Holds Brake | Brakes. |
| Taps Jump just before an edge or a lip | Jumps. The closer to the lip, the higher. |
| Taps it in the air, when the ring closes | Lands. A perfect landing gives up to 18 miles an hour, the more the longer the flight was. A bad one takes up to as much and makes the skis shake (`MOST` in `racer.ts`). |

- **Only the time counts.** There are no points. Bronze, silver, gold and crystal are times (`medals` in `runs.ts`), and every run counts on the same clock.
- **The line is the game.** Up to about three quarters of the way out the edges hold and a turn is almost free. Beyond that the skis slide: tighter, but
  slow (`HOLDS` in `racer.ts`). Deep snow beside a run is slower still. So one looks for the widest way through a bend.
- **Mistakes are short.** Trees, rocks and landings that are too hard are a fall, and less than two seconds later the racer is on the way again, with
  the clock still running. Who only brushes a tree loses speed.
- **A break is fair.** The app's own menu, a call or the pause button stop the clock, and the ride only goes on with the next touch: nobody comes back
  at 80 miles an hour without a thumb on the stick.
- **The ghost** is the best ride so far. Under the clock one reads all the time how far ahead or behind it one is.
- **After the finish** the whole mountain comes into view with the ridden line on it, and tags at the start and at the place that decided the ride.
  The replay shows the ride once more as television would: from the edge of the slope, from the foot of a cliff, from the side, from behind.
- **The leaderboard** has real players only: it comes from Wylnn, if there is a connection. After a ride the panel shows the player's place on it.
  Beside the list are the player's own fastest rides.
- **The rules know nothing of the picture**: `stepSession` goes in steps of its own, so a phone with 60 and one with 120 frames a second plays the
  same, and the time is measured finer than a frame.

## The slope

Evergreen is 1100 metres long, and more than 8,000 trees stand on it. From an open shoulder over the clouds it tips into the wood, where the three runs part, and under
the wood they come together again on the way to the finish. **There are no signs.** One sees where one is going: the wood stands in the middle, tall
flags on the ramps at the left and on the kickers in the wood, and towers of rock beside the cliffs at the right.

| Run | Where | What it is | A clean ride by the test racer |
|---|---|---|---|
| The Trees | middle | The straightest way, right through a dense wood. Two lines wind between the trees (`glade` in `runs.ts`), one faster than the other, and come together at two crooked kickers: the snow leans to one side there, the lip is tilted and points out of the way, a tree hides it, and more trees stand right behind the landing. One has to brake: up to about 75 miles an hour one gets round them, and flat out one does not: behind the first kicker that is a touch, behind the second one a fall. At the end the snow drops away over rocks, without a kicker. With perfect landings it is the fastest way. Without a push at the lips it is the slowest of the three. | 35.0 s |
| The Ramps | left | Wide and groomed. Two ramps more than 400 metres apart, each over four metres high with a blue lip: more than two seconds in the air, a long clean landing, and 18 miles an hour for a perfect one. Between them the run bends to the right and to the left, and the second ramp stands across the fall of the slope. | 35.2 s |
| The Cliffs | right | Three steps of rock right across the run, 5.5, 8 and 10.5 metres deep. One flies out through the gap between the towers. | 35.5 s |

On the leaderboard every slope has its own list, by its `id`. **A change to the slope keeps the `id`**, and so everybody keeps their place, their best time and their ghost. A new `id` takes
all of that away from every player: it is only for a slope that is a different one, and only when that is what is wanted. A list keeps its rules, so all names that ever were have to stay among the choices
in `wylnn.json`: `cloudbreak`, the slope of version 2, `evergreen`, the first Evergreen with its three ramps, `evergreen-2`, the one with straight kickers in the wood, and `evergreen-4`, the name that the slope
of today had in version 3.5.0 only. Its name is `evergreen-3`. What was saved under the other name still counts (`NAMES` in `profile.ts`).

## What keeps it fast

- One pass with hard-wired light: the sun and the shade of the slope are a picture made ahead of time, only the racer casts a shadow that is drawn
  live. About 40 to 75 draw calls and 190,000 to 400,000 triangles in a frame.
- Snow and rocks get coarser with the distance, a tree is one card, and the mountains far away are three pictures.
- `load` in `stage.ts` builds the slope in slices of 12 ms (`rest.ts`), so nothing stands still meanwhile.
- When frames are late the picture gets fewer pixels, never fewer things (`sharpness.ts`).
- Phones that only have the simplest level of WebGPU get the same picture with harder edges (`cut` in `look.ts`).
- All programs for the graphics chip are made while the game loads. During a ride there is not one new one.

## After a change

`assets` is made ahead of time. Run the tool that belongs to the change, from the folder of the game:

```sh
node tools/bake-runs.mjs        # the plan in src/world/runs.ts, tools/runs, or tools/massif
node tools/bake-mountains.mjs   # src/world/light.ts, or tools/mountains
node tools/bake-trees.mjs       # tools/trees
node tools/bake-racer.mjs       # tools/racer
node tools/bake-sounds.mjs      # the tools without a folder: also bake-textures, bake-cloths, bake-icons, bake-letters
```

A test fails when the plan of the slope is no longer the one that its file was made from. Other tests ride every run the way a careful, a good and a
daring player would, and fail when the medals no longer fit.

## Where the artwork comes from

- Everything but the letters is Wylnn's own and is made by the programs in `tools/`: the mountains, trees, snow, the racer, flags, icons and sounds. Mountains,
  trees and the light began as those of `alpenglow`.
- The letters are Barlow Condensed by the Barlow project authors, under the SIL Open Font License (`tools/letters/OFL.txt`). The game has a picture of them, and no font.
- The icon, the cover and the picture shown while loading are pictures from the game.
