# Alpenglow

Snowboarding down ten runs in the high Alps, from the first chair in the morning to the last light on the summits. In 3D, played
in portrait with two thumbs. Built with three.js on WebGPU.

- `src/world`: the runs. `runs.ts` has a plan for each one: its bends, slopes, jumps and gates. `ground.ts` is the snow as the rules
  see it, `place.ts` the file that a run comes in, `light.ts` the sun and the colors of the three times of day.
- `src/sim`: the rules, without any drawing: the ride and the flights (`rider.ts`), names and points of tricks (`tricks.ts`), poses,
  the body and its falls (`body.ts`, `fall.ts`), the camera, goals, the tips for new riders (`coach.ts`). `session.ts` puts one way
  down together, `show.ts` all that is on screen, the title and the calm after the finish too.
- `src/render`: the 3D picture. `stage.ts` puts it together. `look.ts` is the one material that everything is made of, `snow.ts` the
  piste, `vista.ts` the mountains, `overlay.ts` the marks round the rider.
- `src/ui`: the panels over the picture. `pads.ts` turns fingers into the dial and the button.
- `test/`: plays the rules with scripted and with random thumbs, and checks the runs.
- `tools/`: makes everything in `assets`, see below.

## How it plays

| The player | The rider |
|---|---|
| Slides the dial | Carves to that side. The dial comes to wherever the left thumb is. |
| Holds the button on the snow | A tuck: faster. Letting go is a small jump, higher the longer it was held: the ring round the button shows it. |
| Holds the button in the air | A hand on the board, and nothing turns: an Indy, also in a spin. Who holds it on the snow already is just as safe over a jump. |
| Holds it and slides down | A backflip, with the hand on the board. Letting go opens the body for the landing. The slide can begin on the snow: then the flip begins at the lip. |
| Holds it and slides up | A front flip. |
| Holds it and slides to a side | Another grab: Method, Tail and others, by the side, the stance and the flip. |
| Slides the dial in the air | A spin. Together with a flip: a cork, or forwards a misty. How far the dial is out says how flat the cork is. |

- **One throw, one axis**: the body turns round a single axis (`axis` in `rider.ts`): across for a flip, upright for a spin, leaning for a cork.
  It is easy to change while the rider is upright and hardly at all when they are not, as nobody can push off from the air.
- **A flip is let go in time** when it still has about a quarter of the turn to go: the rider sees the snow and stretches out. New
  riders are told "Let go!" early enough for that. Let go earlier, the body turns on slowly and may not get round. The harder the run,
  the less the rider helps themself (`HELP` in `rider.ts`).
- **The thumb does what the rider does**: it holds, and the hand holds; it goes back, and the body goes back. The dial turns the rider to the
  sides, the button over. A slide counts from half a thumb's width (`THROW` in `rider.ts`), and then the flip goes on until the thumb lets go.
- **Points**: 500 for a backflip as the base, more for the harder ones. A grab gets more the longer it is held, and half of that in a flip.
  A shaky landing gives half, a fall nothing. Gates, tricks and clean landings in a row are a chain, which counts everything up to three
  times. A fall ends it.
- **A diamond at the top** stands for each big jump and fills when a trick was landed there. The three goals of a run give diamonds
  as well, those open runs, jackets and boards.
- **After a run** the panel shows the player's place on the leaderboard, between the riders before and after. A place is that of the best ride.
  Older versions of the Wylnn app give a game only the first ten places and the player's own, so there a rider is missing from place 10 on
  (`src/ui/around.ts`).
- **Mistakes are short.** Trees, rocks and a bad landing are a fall, and two seconds later the rider is on the way again. Beside the piste
  the bank leads back to it.
- **The last three runs have harder rules** (`hard` in `runs.ts`), a step more on each: tighter gates, and a landing that is off is sooner a fall
  (`RULES` in `rider.ts`). There is less of the quiet help, too.
- **Quiet help**: the ride straightens on a jump, a flight that would end beside the piste is carried back over it, and nobody flies
  farther than the landing is long.
- **Slow motion** comes with big tricks and can be turned off in the settings.
- **The rules know nothing of the picture**: `stepSession` goes in steps of its own, so a phone with 60 and one with 120 frames a
  second plays the same.

## What keeps it fast

- One pass with hard-wired light: the sun and the shade of a run are a picture made ahead of time, only the rider casts a shadow
  that is drawn live. About 30 to 50 draw calls and 200,000 to 280,000 triangles in a frame.
- Snow, rocks and trees get coarser with the distance. The mountains are three pictures.
- `load` in `stage.ts` builds a run in slices of 12 ms (`rest.ts`), so nothing stands still meanwhile.
- When frames are late the picture gets fewer pixels, never fewer things. It gets them back when that does not help, because a phone
  that saves its battery shows 30 frames a second whatever it draws (`sharpness.ts`).
- All programs for the graphics chip are made while the game loads. During a ride there is not one new one.

## After a change

`assets` is made ahead of time. Run the tool that belongs to the change, from the folder of the game:

```sh
node tools/bake-runs.mjs        # a plan in src/world/runs.ts, or tools/runs
node tools/bake-mountains.mjs   # src/world/light.ts, or tools/mountains
node tools/bake-trees.mjs       # tools/trees; also bake-textures, bake-signs, bake-boards, bake-icons
node tools/bake-rider.mjs       # tools/rider
node tools/bake-sounds.mjs
```

A test fails when the plan of a run is no longer the one that its files were made from. The leaderboard's rules in `wylnn.json` have a copy in
`apps/api/src/builtinLeaderboards.ts` of the `wylnn-app` repository, for as long as the game is also built into the app.

## Where the artwork comes from

- Everything is Wylnn's own and is made by the programs in `tools/`: the mountains, trees, snow, the rider, signs, boards, icons and sounds.
- The lettering on signs and boards is set in Liberation Sans (SIL Open Font License). The font itself is not in the game.
- The icon, the cover and the picture shown while loading are pictures from the game.
