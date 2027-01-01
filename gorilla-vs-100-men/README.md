# 100 Men vs Gorilla

The old argument of the internet, settled by hand: the player is the gorilla, and a hundred men stand around him in a clearing in the jungle. In 3D, played in landscape
with two thumbs. Built with three.js on WebGPU.

- `src/sim`: the rules, without any drawing. `battle.ts` is one fight with its clock and who wins it, `gorilla.ts` what the player does, `crowd.ts` what each of the hundred men
  wants, `tumble.ts` the bodies that fall, `rules.ts` how strong everybody is, `eye.ts` the camera, `ape.ts` and `poses.ts` how the gorilla's body moves, `events.ts` what just
  happened, `profile.ts` what the game remembers.
- `src/render`: the 3D picture. `stage.ts` puts it together. `look.ts` is the light for every material, `gorilla.ts` his skin and fur, `men.ts` the crowd, `jungle.ts`, `ground.ts`,
  `grass.ts`, `litter.ts` and `shafts.ts` the place, `effects.ts` all that flies, `dash.ts` the bars, the words and the controls on top.
- `src/ui`: the panels over the picture. `pads.ts` turns fingers into what the gorilla does.
- `src/world`: who the men are, and how the files with the bodies are read.
- `test/`: bots that play whole fights, from somebody who has never seen the game to somebody who knows every trick, and checks of what they see.
- `tools/`: makes everything in `assets`, and runs the game in a browser, see below.

## How it plays

| The player | The gorilla |
|---|---|
| Drags the left thumb | Runs that way. The stick comes to wherever the thumb is. |
| Holds Swipe | Swings his arms, left and right, and throws men off their feet. |
| Taps Slam | Jumps up and comes down on both fists. Everybody close goes down, and who hangs on him falls off. |
| Taps Grab, then Throw | Takes a man in his fist, and throws him at the others. |
| Taps Charge | Runs right through them. The way out when too many are close. |
| Taps Roar, when its ring is full | Beats his chest and roars. It scares them, gives him some life back, and for nine seconds he is stronger and hardly feels anything. |
| Taps anywhere, when they have pulled him down | Pulls himself free, and throws them all off. |
| Drags a finger anywhere else | Looks around. |

- **Every man who goes down makes him angrier**, and a full ring means: roar. So who attacks gets the means to go on, and who hides does not.
- **They jump on his back.** Each man there bites and slows him down, and seven of them pull him down under a heap of bodies (`heap` in `rules.ts`). Then only tapping helps.
- **The men get bolder.** At the start eight dare to go for him at a time, later twenty, and each blow hurts more the longer it takes. The last twelve are tired.
- **No two men fall the same way.** A man who is hit becomes thirteen weights and some lines between them, and falls, rolls and piles up as he was hit. Who can still stand gets up
  again, with a motion that begins where the body lies.
- **There is no blood.** They are knocked out, and some of them get up at the end to cheer if the men have won.
- **How hard it is** was measured with the bots in `test/bots.ts`: who only hits the big button gets most of them and then loses most of the time, and who uses everything wins
  with half a life left. The tests fail when that is no longer so.
- **The leaderboard** counts the men who went down, and for those who got all hundred the time. It has real players only: it comes from Wylnn, if there is a connection.
- **The rules know nothing of the picture**, and the fight is as hard on a phone with 30 pictures a second as on one with 90.

## What keeps it fast

- One pass with hard-wired light. About 50 draw calls and 90,000 to 180,000 triangles in a picture.
- The men are drawn by the graphics chip alone: it reads their motions out of one picture, whose rows are the moments and whose columns are the bones. Only who falls gets his bones
  from outside. Ten figures, each in three levels of detail, make the hundred men, with skin, hair and clothes of their own.
- The fur is the skin drawn sixteen times, each time a little further out, with holes between the hairs.
- Everything about the men is in long lists of numbers and nothing is made anew during a fight, so nothing has to be cleaned up either. The rules take about half a millisecond without a
  compiler, because a phone has none for a game (`tools/speed.mjs`).
- When pictures are late they get fewer pixels, then less fur and grass, never fewer men (`sharpness.ts`).
- All programs for the graphics chip are made while the game loads. During a fight there is not one new one.
- Phones that only have the simplest level of WebGPU get the same picture with harder edges (`cut` in `look.ts`).

## Work on it without a phone

```sh
npm run browser                # the whole game at http://localhost:8090, with keys in place of thumbs
npm run browser out/           # the same as plain files in a folder, for any place that shows web pages (needs WebGPU)
node tools/drive.mjs out/ 'start; hold w; run 2000; press k; run 400; shot slam'   # plays it with a script and takes pictures
node tools/shot.mjs gorilla out.png turn=30,far=4,roar=1                           # the gorilla in a studio, also men and fight
node tools/balance.mjs '{}' '{"punch":0.02}'                                       # how the bots do, with these rules and with others
node tools/speed.mjs                                                               # how long the rules take
```

With `?chip=plain` in the address the browser has only what every graphics chip has, and with `?chip=old` only what the oldest phones have (`tools/browser/chip.ts`). Nothing of `tools` is in
the published game.

## After a change

`assets` is made ahead of time. What each tool needs is in [tools/art/README.md](tools/art/README.md).

```sh
python tools/art/gorilla.py     # the gorilla: his body, his fur and his skin
python tools/art/men.py         # the men and their clothes
python tools/art/moves.py       # how the men move
python tools/art/jungle.py      # the plants around the clearing
python tools/art/pictures.py    # fur, mud, grass, dust, and the map of the clearing
python tools/art/letters.py     # the letters, the signs on the buttons and the small picture of him
python tools/art/sounds.py      # all sounds
python tools/art/icon.py        # the icon
node tools/shot.mjs fight assets/cover.jpg width=1920,height=1080,who=player,seed=16,find=burst,after=1.14,own=1,turn=17,far=5.7,aim=1.75,high=0.85,fov=44
```

The limits of `millis` in `wylnn.json` have to be those in `profile.ts`, and a test says so. The board on the leaderboard keeps its rules for good.

## Where the artwork comes from

The game is made for Wylnn from scratch. The idea came from a video that Leo Elory ([@Leo_Elory](https://x.com/leo_elory/status/2138710640244265329)) posted of a browser game of their own. Nothing of
that game is in this one, neither code nor pictures nor sounds.

- **The gorilla** and **the men** begin as the free body of MakeHuman (CC0), and so do the clothes. `gorilla_shape.py` makes an ape of it, and the muscles, the fur and the face are made here.
- **The plants** are rendered from models of [Poly Haven](https://polyhaven.com) (CC0), and so are the mud and the grass of the ground.
- **The motions of the men** come from the two Universal Animation Libraries by [Quaternius](https://quaternius.com) (CC0). Kicks, jumps, how they hang on, and everything that the gorilla does
  are made here.
- **The sounds** are mixed from recordings that are free to use (CC0) and from sounds made by `sounds.py`. The recordings are listed in the README of the tools.
- **The letters** are Anton by the Anton project authors and Barlow Condensed by the Barlow project authors, both under the SIL Open Font License (`tools/letters`). The game has a picture of them, and no font.
- **The icon and the cover** are pictures from the game.
