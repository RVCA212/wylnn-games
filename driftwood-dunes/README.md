# Driftwood Dunes

Eighteen holes of golf on a links by the sea, in 3D, played upright with one thumb: a drag to aim and three taps on a
meter to swing. Built with three.js on WebGPU.

- `src/course`: the course. `layout.ts` is where the eighteen holes are written down, `shapes.ts` gives them their
  fairways, greens, bunkers and tees, and `land.ts` reads the finished heights and trees and says what a ball lies on.
- `src/sim`: the rules, without any drawing: the ball in the air and on the ground (`ball.ts`, `turf.ts`), the clubs and
  what a swing gives the ball (`clubs.ts`), the meter (`meter.ts`), the weather, the caddie and the aiming (`caddie.ts`,
  `aim.ts`), the round with its penalties and its card (`round.ts`), the camera and the save data. `play.ts` puts them
  together: it is the whole game without a screen.
- `src/golfer`: how the golfer stands and swings, as a place and a turn for every bone (`rig.ts`), what it does before
  and after a swing (`manner.ts`: the waggle, the look at the target, the held finish, the reactions), how the hands close
  round the club (`grip.ts`), the reader for the model, and what has to be mended in it (`mend.ts`). `outfit.ts` lists
  the clothes and colors that players choose from, and `clothes.ts` makes the pieces.
- `src/render`: the 3D picture. `stage.ts` puts it together and `show.ts` puts a round on it. `look.ts` holds the light
  and the weather for all materials, which make the final color themselves, in one pass over the picture, and the small
  shadow map that is only for the golfer. `ground.ts` draws the land from the height map, `grass.ts` the blades near the
  camera, `trees.ts` the trees, `overlay.ts` the meter.
- `src/ui`: the panels over the picture. `hudModel.ts` works out what they say, `Menu.tsx` holds the help that players
  read, and `Wardrobe.tsx` is where they dress the golfer.
- `test/`: measures the ball against what launch monitors publish, checks the course, the golfer's bones and
  clothes and the camera, and plays rounds with bots of different skill. `wild.test.ts` plays whole rounds with thumbs that tap and
  drag at random, and checks that no round gets stuck, loses its ball or cannot be opened again.

## How it plays

- **Aiming.** The caddie hands over a club and a kind of shot, and sets a mark where the ball should land. A drag on
  the course moves the mark. The caddie and the line of the shot do not use a formula for distance: they fly the
  planned ball over the real land (`aim.ts`), so a hill, a bad lie and a shaped shot are allowed for by what happens
  to the ball.
- **The swing** is three taps: one starts it, one sets the power, one strikes the ball. The time from the top of the
  swing down to the ball is always the same for a level, so it is a tempo that can be learned. Early closes the club
  face and the ball goes left, late leaves it open and the ball goes right. Far too early or too late is a fat or a
  thin shot.
- **The ball** flies with drag and lift that depend on its spin, so the wind does more to a high shot than to a low
  one. It bounces, checks and rolls by what it lands on (`turf.ts`). Rough and sand take speed and spin away. With the
  ball above the feet a shot draws, below them it fades. On a green the ball follows the slope.
- **Three levels** (`LEVELS` in `clubs.ts`): Casual has a wide window for the strike, a line that allows for the wind,
  and the whole line of a putt. Pro has a tighter window, no wind in the line and only the start of a putt. Tour swings
  faster, shows no line for a putt and has more wind.
- **Four kinds of weather** (`weather.ts`): a still morning, a sea breeze, a links day with hard ground, and showers
  that slow the greens.
- **The rules** (`round.ts`) are those of stroke play, with the corners rounded off for a phone. Water costs a stroke
  and the ball is dropped on grass by where it went in, no nearer to the hole. Out of bounds costs a stroke and is
  played again from the same place. The menu lets the player take that penalty by choice. A putt that stops next to the
  hole is given, and at six over par the ball is picked up.
- **The outfit** is a hat, a shirt, trousers or shorts, and shoes, each in one of ten colors. It is saved at once and
  changes nothing in the play. The bucket hat, the cap, the visor, the collar, the belt, the shorts and the bare legs
  are made in code (`clothes.ts`) round the body of the model; the shader in `render/golfer.ts` paints the stripes, the
  argyle and the seams.
- **A round is plain data.** It is stored after every stroke, so a round that was left can be played on later.
- **The rules know nothing of the picture.** The ball moves in steps of the same length whatever the phone does, and
  the meter only knows the times of the taps, which the screen hands in.

## After a change to the course

The height map and the pictures of turf, slopes and light in `assets/course` are made ahead of time from
`src/course/layout.ts`. A test fails when they no longer fit the course. Then run:

```sh
node tools/make-course.mjs
```

With `--preview map.png` it only draws a map to look at.

## Where the artwork comes from

- The code, the course and the sounds are Wylnn's own. The sounds come from `scripts/generate-artwork.mjs` in the `wylnn-app` repository, and
  everything in `assets/course` from `tools/make-course.mjs`, except for the leaves of the trees, `boughs.jpg`, which
  `tools/make-trees.mjs` paints.
- The golfer in `assets/person` is made from the base mesh and system assets of
  [MakeHuman](http://www.makehumancommunity.org) (CC0).
- The icon and the cover are pictures from the game.
