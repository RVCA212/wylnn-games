# Crosswords

A daily Expert crossword for Wylnn on an 11×11 grid. Every puzzle has Merriam-Webster's Word of the Day for its date as one of its answers, and the Easter egg button shows that word and what it means. The game opens on the newest puzzle, and the row of days scrolls back through all the earlier ones. Tap any square to select an entry, tap the active clue or current gold square to switch between Across and Down, and use the built-in keyboard to fill the grid. Settings has a choice of vibes: Light, Dark, Wylnn, Boyish, Girlish, Nature, Cyberpunk and Monochrome. Check marks any wrong letters without revealing the answer. The light bulb reveals a letter or a word, which leaves a corner mark on those squares. Settings can hide the light bulb. A timer starts with the first letter, and solving a puzzle on days in a row builds a streak. Progress is saved separately for each calendar day.

## Add a day

Games cannot go online, so each day's word and puzzle are part of the game, in `src/puzzles.ts`. Merriam-Webster publishes the word at midnight Eastern time, in [its feed](https://www.merriam-webster.com/wotd/feed/rss2). Add an entry with that `date`, publish a new version, and the day shows up in the game once the player's own calendar reaches it. Until then, the game opens on the newest puzzle it has. `npm test` checks that:

- there is a puzzle for every day, without gaps, on an 11×11 symmetrical grid that no other day has;
- the Word of the Day is one of the answers;
- every square is part of an Across and a Down word, and every word has a clue that fits two lines;
- answers do not come back on other days, except for three-letter words, which may come back once.

Write the meaning, example and origin in your own words: Merriam-Webster's texts are copyrighted.

## Add a vibe

Give it an id, a name and three emojis in `vibes`, in `src/theme.ts`, and its main colors in `themes`. The `vibe` function works out the other colors, and Settings shows the new vibe by itself. Players see the emojis, and screen readers say the name. `npm test` checks that its text is readable and that the squares of the active word stand out. Keep the ids that exist: they are in the players' saved settings.

## Develop

```sh
npm install
npm run dev
```

`npm run dev` prints an address and a QR code. On your phone, scan the code with the camera, or open
Wylnn > Settings > Developer mode > Open a game from my computer and enter the address. Then tap
Connect and Play. The game reloads whenever you save a file, and what it logs with `console.log`
shows up in your terminal. Your phone and your computer need to be on the same network.

`npm run typecheck` checks the code with TypeScript, and `npm test` checks the puzzles and the game's rules.

## Publish

```sh
npx wylnn login --api <url>   # once, with the address of the Wylnn API
npm run publish               # builds the game and submits it for review
npx wylnn status              # shows how the review is going
```

Every release needs a higher `version` in `wylnn.json`.

## What is where

- `wylnn.json`: the game's id, name, version, icon and catalog listing.
- `src/index.tsx`: registers the game with Wylnn.
- `src/Game.tsx`: the game itself.
- `src/Board.tsx`: the board.
- `src/theme.ts`: the vibes and their colors.
- `src/crossword.ts`: the rules: building grids, moving around them and the schedule of days.
- `src/puzzles.ts`: the puzzles, with their clues and Words of the Day.
- `assets/celebration.mp3`: the cheer for a solved puzzle, mixed from CC0 recordings on Freesound by Sadiquecat (810904),
  JonathanHoleton (719476) and Kinoton (511788), with synthesized chimes.
- `assets/icon.png`: the catalog icon, a square PNG of at least 256x256 pixels. Replace it with your own.

Games can use React Native's core components and everything in `@wylnn/sdk`: save data, haptics,
sound, the pause state and safe-area insets. `wylnn build` tells you when something is not available
to games.
