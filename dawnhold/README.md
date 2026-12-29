# Dawnhold

A real-time strategy game for [Wylnn](https://wylnn.com), drawn with Skia. Gather food, wood and
ore, raise a village around your hold, grow through four eras and take the rival hold.

It is a complete game that is published on Wylnn, and an example of how to make one: a simulation
that is separate from the drawing, a map drawn with Skia, touch gestures, sound, and matches that
are saved on the device.

![Dawnhold](assets/cover.png)

## Develop

You need Node.js 22 or newer.

```sh
npm install
npm run dev
```

`npm run dev` prints an address and a QR code. On your phone, scan the code with the camera, or open
Wylnn > Settings > Developer mode > Open a game from my computer and enter the address. Then tap
Connect and Play. The game reloads whenever you save a file. Your phone and your computer need to be
on the same network.

```sh
npm test            # the rules of the game, the opponents, the camera and the gestures
npm run typecheck
npm run build       # the pack, in .wylnn/
```

## What is where

- `wylnn.json`: the game's id, name, version, artwork and catalog listing.
- `src/index.tsx`: registers the game with Wylnn. `src/Game.tsx` is the game's root component.
- `src/sim/`: the rules, with no drawing and no React: the map, commands, paths, vision, the rival
  clans and the save format. `defs.ts` has the numbers: what everything costs and how strong it is.
- `src/daily.ts`: the daily battle, one match a day that is the same for every player. The date decides
  the map and the rivals. `wylnn.json` describes its leaderboards, and `src/ui/Daily.tsx` shows them.
- `src/draw/`: the map, buildings and figures, drawn with Skia.
- `src/ui/`: the title screen, the panels on top of the map, gestures and the running match.
- `test/`: unit tests.
- `scripts/generate-artwork.mjs`: makes the images in `assets/`.
- `scripts/generate-music.mjs`: makes the music. It needs a Mac with ffmpeg.
- `scripts/generate-sounds.mjs`: makes the sounds out of recordings of people, tools and instruments,
  all in the public domain (CC0). It lists where each one comes from. It needs a Mac with ffmpeg.
